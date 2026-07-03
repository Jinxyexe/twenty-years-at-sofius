/* ==========================================================================
   FNAF 2 Birthday Dashboard - Core Engine Script
   ========================================================================== */

// Audio Variables
let audioCtx = null;
let humOsc = null;
let humOsc2 = null;
let humGain = null;
let synthSequence = null;
let currentStep = 0;
let isPlaying = false;
let playTimer = null;
let startTime = 0;
const songLength = 90; // Seconds

// Game System Variables
let currentCam = 'cam1';
let musicBoxPct = 100;
let flashlightBattery = 100;
let isWinding = false;
let windInterval = null;
let drainInterval = null;
let gameClockInterval = null;
let gameHour = 12; // starts at 12:00 AM
let gameMinutes = 0;
let isShiftWon = false;
let isGameOver = false;
let isSpecialAccessMode = false;

// Global Music Player Playlist and Track Index
let localTracks = []; // Loaded dynamically at startup
let currentTrackIndex = 0;

/* ==========================================================================
   IndexedDB & GitHub Sync Integration for Custom Songs
   ========================================================================== */
const DB_NAME = 'fnafSongsDB';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

function initIndexedDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'name' });
            }
        };
        request.onsuccess = (e) => {
            resolve(e.target.result);
        };
        request.onerror = (e) => {
            console.error("IndexedDB initialization error:", e.target.error);
            reject(e.target.error);
        };
    });
}

function saveTrackToIndexedDB(name, blob) {
    return initIndexedDB().then(db => {
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.put({ name: name, blob: blob });
            request.onsuccess = () => resolve();
            request.onerror = (e) => reject(e.target.error);
        });
    });
}

function getTrackBlobFromIndexedDB(name) {
    return initIndexedDB().then(db => {
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(name);
            request.onsuccess = (e) => {
                if (e.target.result) {
                    resolve(e.target.result.blob);
                } else {
                    reject(new Error("Track not found in database: " + name));
                }
            };
            request.onerror = (e) => reject(e.target.error);
        });
    });
}

function getAllTracksFromIndexedDB() {
    return initIndexedDB().then(db => {
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.getAll();
            request.onsuccess = (e) => {
                resolve(e.target.result || []);
            };
            request.onerror = (e) => reject(e.target.error);
        });
    });
}

function deleteTrackFromIndexedDB(name) {
    return initIndexedDB().then(db => {
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.delete(name);
            request.onsuccess = () => resolve();
            request.onerror = (e) => reject(e.target.error);
        });
    });
}

// Convert File object to Base64
function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
            const base64 = reader.result.split(',')[1];
            resolve(base64);
        };
        reader.onerror = error => reject(error);
    });
}

function getGitHubSyncConfig() {
    const saved = localStorage.getItem('fnaf_github_sync_config');
    if (!saved) return null;
    try {
        const config = JSON.parse(saved);
        if (config.user && config.repo && config.token) {
            return config;
        }
    } catch (e) {}
    return null;
}

function saveGitHubSyncSettings() {
    const user = document.getElementById('settings-github-user').value.trim();
    const repo = document.getElementById('settings-github-repo').value.trim();
    const branch = document.getElementById('settings-github-branch').value.trim() || 'main';
    const token = document.getElementById('settings-github-token').value.trim();

    const config = { user, repo, branch, token };
    localStorage.setItem('fnaf_github_sync_config', JSON.stringify(config));

    const statusEl = document.getElementById('settings-sync-status');
    if (statusEl) {
        statusEl.textContent = "Sync Settings Saved";
        statusEl.style.color = '#00f3ff';
    }
    if (typeof playBleepSound === 'function') {
        playBleepSound(660);
    }
}

function loadGitHubSyncSettings() {
    const saved = localStorage.getItem('fnaf_github_sync_config');
    if (!saved) return;
    try {
        const config = JSON.parse(saved);
        if (document.getElementById('settings-github-user')) {
            document.getElementById('settings-github-user').value = config.user || '';
        }
        if (document.getElementById('settings-github-repo')) {
            document.getElementById('settings-github-repo').value = config.repo || '';
        }
        if (document.getElementById('settings-github-branch')) {
            document.getElementById('settings-github-branch').value = config.branch || 'main';
        }
        if (document.getElementById('settings-github-token')) {
            document.getElementById('settings-github-token').value = config.token || '';
        }
        const statusEl = document.getElementById('settings-sync-status');
        if (statusEl && config.user && config.repo && config.token) {
            statusEl.textContent = "Sync Configured";
            statusEl.style.color = '#00f3ff';
        }
    } catch (e) {
        console.error("Error loading GitHub Sync settings:", e);
    }
}

async function pushTrackToGitHub(file, songName) {
    const config = getGitHubSyncConfig();
    if (!config) return null;

    const { user, repo, branch, token } = config;
    const statusEl = document.getElementById('settings-sync-status');
    const updateStatus = (msg, error = false) => {
        if (statusEl) {
            statusEl.textContent = msg;
            statusEl.style.color = error ? '#ff0055' : '#00f3ff';
        }
        console.log(`[GitHub Sync] ${msg}`);
    };

    updateStatus("Reading file...");
    const base64Content = await fileToBase64(file);
    const mp3Path = `fnaf-songs/${file.name}`;

    try {
        // 1. Upload .mp3 file
        updateStatus("Uploading MP3 to GitHub...");
        const mp3Url = `https://api.github.com/repos/${user}/${repo}/contents/${mp3Path}`;
        
        let sha = null;
        try {
            const checkRes = await fetch(mp3Url, {
                headers: { 'Authorization': `token ${token}` }
            });
            if (checkRes.ok) {
                const checkData = await checkRes.json();
                sha = checkData.sha;
            }
        } catch (e) {}

        const mp3Body = {
            message: `Upload custom song: ${file.name}`,
            content: base64Content,
            branch: branch
        };
        if (sha) mp3Body.sha = sha;

        const mp3Res = await fetch(mp3Url, {
            method: 'PUT',
            headers: {
                'Authorization': `token ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(mp3Body)
        });

        if (!mp3Res.ok) {
            const errData = await mp3Res.json();
            throw new Error(`MP3 upload failed: ${errData.message || mp3Res.statusText}`);
        }

        // 2. Fetch playlist.json to update it
        updateStatus("Fetching playlist.json...");
        const playlistUrl = `https://api.github.com/repos/${user}/${repo}/contents/playlist.json`;
        let playlistSha = null;
        let playlistTracks = [];

        const playlistRes = await fetch(playlistUrl, {
            headers: { 'Authorization': `token ${token}` }
        });

        if (playlistRes.ok) {
            const playlistData = await playlistRes.json();
            playlistSha = playlistData.sha;
            const decodedContent = atob(playlistData.content.replace(/\s/g, ''));
            playlistTracks = JSON.parse(decodedContent);
        } else {
            // Fallback to default playlist structure
            playlistTracks = [
                { name: "Join Us For A Bite", path: "fnaf-songs/join_us_for_a_bite.mp3" },
                { name: "Never Be Alone", path: "fnaf-songs/never_be_alone.mp3" },
                { name: "Stay Calm", path: "fnaf-songs/stay_calm.mp3" },
                { name: "Below The Surface", path: "fnaf-songs/below_the_surface.mp3" }
            ];
        }

        // Avoid duplicate paths
        const exists = playlistTracks.some(t => t.path === mp3Path);
        if (!exists) {
            playlistTracks.push({ name: songName, path: mp3Path });
        }

        // 3. Commit updated playlist.json
        updateStatus("Updating playlist.json...");
        const updatedContentBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(playlistTracks, null, 4))));
        const playlistBody = {
            message: `Update playlist.json for song: ${songName}`,
            content: updatedContentBase64,
            branch: branch
        };
        if (playlistSha) playlistBody.sha = playlistSha;

        const updatePlaylistRes = await fetch(playlistUrl, {
            method: 'PUT',
            headers: {
                'Authorization': `token ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(playlistBody)
        });

        if (!updatePlaylistRes.ok) {
            const errData = await updatePlaylistRes.json();
            throw new Error(`Playlist update failed: ${errData.message || updatePlaylistRes.statusText}`);
        }

        updateStatus("SYNC COMPLETE! Rebuilding Page...");
        setTimeout(() => {
            updateStatus("Sync Settings Saved");
        }, 5000);

        return mp3Path;
    } catch (err) {
        console.error("GitHub Sync Error:", err);
        updateStatus(`SYNC ERROR: ${err.message}`, true);
        return null;
    }
}

async function deleteTrackFromGitHub(trackPath) {
    const config = getGitHubSyncConfig();
    if (!config) return;

    const { user, repo, branch, token } = config;
    const statusEl = document.getElementById('settings-sync-status');
    const updateStatus = (msg, error = false) => {
        if (statusEl) {
            statusEl.textContent = msg;
            statusEl.style.color = error ? '#ff0055' : '#00f3ff';
        }
    };

    updateStatus("Removing track from GitHub...");
    try {
        const playlistUrl = `https://api.github.com/repos/${user}/${repo}/contents/playlist.json`;
        const playlistRes = await fetch(playlistUrl, {
            headers: { 'Authorization': `token ${token}` }
        });

        if (!playlistRes.ok) return;

        const playlistData = await playlistRes.json();
        const playlistSha = playlistData.sha;
        const decodedContent = atob(playlistData.content.replace(/\s/g, ''));
        let playlistTracks = JSON.parse(decodedContent);

        playlistTracks = playlistTracks.filter(t => t.path !== trackPath);

        const updatedContentBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(playlistTracks, null, 4))));
        const playlistBody = {
            message: `Remove track from playlist: ${trackPath}`,
            content: updatedContentBase64,
            branch: branch,
            sha: playlistSha
        };

        await fetch(playlistUrl, {
            method: 'PUT',
            headers: {
                'Authorization': `token ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(playlistBody)
        });
        
        updateStatus("Removed from GitHub!");
        setTimeout(() => {
            updateStatus("Sync Settings Saved");
        }, 3000);
    } catch (e) {
        console.error("Error updating GitHub playlist on delete:", e);
        updateStatus("Error removing from GitHub", true);
    }
}

async function loadPlaylist() {
    // 1. Load from playlist.json
    try {
        const res = await fetch('playlist.json');
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
                localTracks = data;
            }
        }
    } catch (e) {
        console.warn("Could not fetch playlist.json, using default tracks.", e);
        localTracks = [
            { name: "Join Us For A Bite", path: "fnaf-songs/join_us_for_a_bite.mp3" },
            { name: "Never Be Alone", path: "fnaf-songs/never_be_alone.mp3" },
            { name: "Stay Calm", path: "fnaf-songs/stay_calm.mp3" },
            { name: "Below The Surface", path: "fnaf-songs/below_the_surface.mp3" }
        ];
    }

    // 2. Load from IndexedDB
    try {
        const localItems = await getAllTracksFromIndexedDB();
        localItems.forEach(item => {
            // Verify if it doesn't already exist in the list (loaded from playlist.json)
            const exists = localTracks.some(t => t.name === item.name || t.path === `indexeddb:${item.name}`);
            if (!exists) {
                localTracks.push({ name: item.name.replace(/\.[^/.]+$/, ""), path: `indexeddb:${item.name}` });
            }
        });
    } catch (e) {
        console.error("Error loading tracks from IndexedDB:", e);
    }
}


// Configs
const DRAIN_RATE = 0.5; // % per second for Music Box
const BATTERY_DRAIN_RATE = 0.2; // % per second for Flashlight when mouse moves
let isMouseMoving = false;
let mouseMoveTimeout;

document.addEventListener('DOMContentLoaded', async () => {
    // Dynamic playlist initialization
    await loadPlaylist();

    initFlashlightTracker();
    initTitleScreen();
    initCameraNavigation();
    initMusicBoxWinder();
    initCakeInteraction();
    initComplimentJar();
    initMusicBoxPlayer();
    initPolaroidGallery();
    initLetterModal();
    initWishesGrid();
    initCalibrationSettings();
    initMapToggle();
    initStageLightsControl();
    initCanvasNoise();
    initTimelineInteractive();
    initRetroComputer();
});

/* ==========================================================================
   1. Flashlight Tracking & Battery System
   ========================================================================== */
function initFlashlightTracker() {
    const body = document.body;
    
    // Follow mouse coordinates for flashlight effect
    window.addEventListener('mousemove', (e) => {
        if (isGameOver || isShiftWon) return;
        
        body.style.setProperty('--mouse-x', `${e.clientX}px`);
        body.style.setProperty('--mouse-y', `${e.clientY}px`);
        
        // Track flashlight battery depletion on mouse movement
        if (flashlightBattery > 0) {
            isMouseMoving = true;
            clearTimeout(mouseMoveTimeout);
            mouseMoveTimeout = setTimeout(() => {
                isMouseMoving = false;
            }, 300);
        }
    });

    // Device orientation support for mobile flashlight movement
    window.addEventListener('deviceorientation', (e) => {
        if (isGameOver || isShiftWon || !e.gamma || !e.beta) return;
        // Map tilt values to screen coordinates
        const x = (e.gamma + 90) / 180 * window.innerWidth;
        const y = (e.beta + 90) / 180 * window.innerHeight;
        body.style.setProperty('--mouse-x', `${x}px`);
        body.style.setProperty('--mouse-y', `${y}px`);
    });

    // Spacebar to recharge flashlight (Dynamo cranking style)
    window.addEventListener('keydown', (e) => {
        if (e.code === 'Space' && (isGameOver === false)) {
            e.preventDefault();
            rechargeFlashlight();
        }
    });

    // Click battery meter to recharge
    const batteryMeter = document.getElementById('flashlight-battery-bar');
    if (batteryMeter) {
        batteryMeter.addEventListener('click', () => {
            rechargeFlashlight();
        });
    }
}

function rechargeFlashlight() {
    if (flashlightBattery >= 100) return;
    flashlightBattery = Math.min(100, flashlightBattery + 25);
    updateBatteryUI();
    playBleepSound(600); // Recharge cranking chime
    
    // Toggle flashlight visual back on
    if (flashlightBattery > 10) {
        document.body.classList.remove('battery-dead');
        document.body.style.setProperty('--mouse-x', `${window.innerWidth / 2}px`);
        document.body.style.setProperty('--mouse-y', `${window.innerHeight / 2}px`);
    }
}

function updateBatteryUI() {
    const fill = document.getElementById('flashlight-battery-fill');
    const pct = document.getElementById('flashlight-battery-pct');
    const bar = document.getElementById('flashlight-battery-bar');
    
    if (fill && pct && bar) {
        fill.style.width = `${flashlightBattery}%`;
        pct.textContent = `${Math.floor(flashlightBattery)}%`;
        
        if (flashlightBattery < 25) {
            bar.classList.add('low');
        } else {
            bar.classList.remove('low');
        }
    }
}

/* ==========================================================================
   2. Title Screen Controls
   ========================================================================== */
function initTitleScreen() {
    const startBtn = document.getElementById('btn-start-shift');
    const specialAccessBtn = document.getElementById('btn-special-access');
    const systemResetBtn = document.getElementById('btn-about-theme');
    const titleContainer = document.getElementById('title-screen');
    const monitorInterface = document.getElementById('monitor-interface');

    // Menu button hover pointer syncing
    const menuButtons = document.querySelectorAll('.menu-btn');
    menuButtons.forEach(btn => {
        btn.addEventListener('mouseenter', () => {
            menuButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            playBleepSound(220);
        });
    });

    function runShiftStartSequence() {
        // Initialize Audio context on click due to browser policies
        initAudio();
        
        // Prevent multiple clicks
        if (startBtn) startBtn.style.pointerEvents = 'none';
        if (specialAccessBtn) specialAccessBtn.style.pointerEvents = 'none';
        
        // Reveal clock roll overlay
        const clockRollOverlay = document.getElementById('clock-roll-overlay');
        const clockRollDate = document.getElementById('clock-roll-date');
        const hourWrapper = document.getElementById('hour-scroll-wrapper');
        const ampmLabel = document.getElementById('clock-ampm');
        const clockTimeContainer = document.querySelector('.clock-roll-time');
        
        if (clockRollOverlay && clockRollDate && hourWrapper && ampmLabel && clockTimeContainer) {
            // Reset states
            hourWrapper.style.transition = 'none';
            hourWrapper.innerHTML = `
                <div class="hour-digit">11</div>
                <div class="hour-digit">12</div>
            `;
            hourWrapper.style.transform = 'translateY(0)';
            hourWrapper.getBoundingClientRect(); // force reflow
            hourWrapper.style.transition = 'transform 1.2s cubic-bezier(0.77, 0, 0.175, 1)';
            clockRollDate.textContent = 'JULY 3RD';
            ampmLabel.textContent = 'PM';
            clockRollDate.classList.remove('midnight-flash');
            clockTimeContainer.classList.remove('midnight-flash');
            
            clockRollOverlay.classList.add('active');
            playBleepSound(300);
            
            // Wait 0.8s for overlay fade-in to complete
            setTimeout(() => {
                // Play starting click / clock tick sound
                playClockTick();
                
                // Slide the hour digits container up by 120px to show '12'
                hourWrapper.style.transform = 'translateY(-120px)';
                
                // Halfway through the slide (600ms), update indicators (PM -> AM, July 3rd -> July 4th)
                setTimeout(() => {
                    clockRollDate.textContent = 'JULY 4TH';
                    ampmLabel.textContent = 'AM';
                    playClockTick();
                }, 600);
                
                // When the slide finishes (1.2s), strike midnight and trigger bell chime
                setTimeout(() => {
                    playClockChime();
                    
                    // Add screen shake effect to body to simulate heavy power start
                    document.body.classList.add('screen-shake');
                    setTimeout(() => {
                        document.body.classList.remove('screen-shake');
                    }, 400);
                    
                    // Hold screen at midnight (July 4th) for 1.8s, then fade to main dashboard
                    setTimeout(() => {
                        titleContainer.classList.add('hidden');
                        clockRollOverlay.classList.remove('active');
                        monitorInterface.classList.remove('hidden');
                        
                        startAmbientHum();
                        startShiftSystem();
                        
                        if (startBtn) startBtn.style.pointerEvents = 'auto';
                        if (specialAccessBtn) specialAccessBtn.style.pointerEvents = 'auto';
                    }, 1800);
                }, 1200);
            }, 800);
        } else {
            // Fallback if overlay elements are missing
            titleContainer.classList.add('hidden');
            monitorInterface.classList.remove('hidden');
            startAmbientHum();
            startShiftSystem();
            if (startBtn) startBtn.style.pointerEvents = 'auto';
            if (specialAccessBtn) specialAccessBtn.style.pointerEvents = 'auto';
        }
    }

    if (startBtn) {
        startBtn.addEventListener('click', () => {
            isSpecialAccessMode = false;
            runShiftStartSequence();
        });
    }

    if (specialAccessBtn) {
        specialAccessBtn.addEventListener('click', () => {
            isSpecialAccessMode = true;
            runShiftStartSequence();
        });
    }

    systemResetBtn.addEventListener('click', () => {
        initAudio();
        // Play system reset chime
        playMelody(true);
        // Flicker effect on logo
        const titles = document.querySelectorAll('.fnaf-title');
        titles.forEach(t => {
            t.style.animation = 'flash 0.1s 5 alternate';
            setTimeout(() => {
                t.style.animation = '';
            }, 500);
        });
    });
    
    window.switchCameraView = function(targetCam) {
        const normalizedCam = targetCam.replace('-', '').toLowerCase();
        const targetBtn = document.querySelector(`.cam-button[data-cam="${normalizedCam}"]`);
        if (targetBtn) {
            targetBtn.click();
        }
    };
}

/* ==========================================================================
   3. Security Camera Navigational Logic
   ========================================================================== */
function initCameraNavigation() {
    const buttons = document.querySelectorAll('.cam-button');
    const views = document.querySelectorAll('.feed-view');
    const camNameLabel = document.getElementById('cam-name');
    const staticOverlay = document.getElementById('static-screen');

    const camLabels = {
        'cam1': 'CAM 01: PARTY ROOM',
        'cam2': 'CAM 02: PRIZE CORNER',
        'cam3': 'CAM 03: SUPPLY CLOSET',
        'cam4': 'CAM 04: PARTS & SERVICE',
        'cam5': 'CAM 05: SHOW STAGE',
        'cam6': 'CAM 06: SAFE ROOM'
    };

    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetCam = btn.getAttribute('data-cam');
            if (targetCam === currentCam || isGameOver || isShiftWon) return;

            // Click Sound & Hiss
            playBleepSound(300);
            playStaticSound(0.35);
            
            // Trigger Visual Static flicker immediately over the old camera
            staticOverlay.classList.add('active');
            
            // Change Active Button immediately for snappy navigation feedback
            buttons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Wait 160ms for static to fully cover the screen before switching the feed
            setTimeout(() => {
                // Change Active View
                views.forEach(view => view.classList.remove('active'));
                const targetView = document.getElementById(`feed-${targetCam}`);
                if (targetView) targetView.classList.add('active');

                // Reset cupcake looks if switching away from CAM 03
                if (targetCam !== 'cam3') {
                    const pupilL = document.getElementById('cupcake-eye-l');
                    const pupilR = document.getElementById('cupcake-eye-r');
                    const faceGroup = document.getElementById('cupcake-face-group');
                    if (pupilL) pupilL.style.transform = '';
                    if (pupilR) pupilR.style.transform = '';
                    if (faceGroup) faceGroup.style.transform = '';
                }

                // Update Header Label
                currentCam = targetCam;
                if (camNameLabel) {
                    camNameLabel.textContent = camLabels[targetCam];
                }
            }, 160);

            // Remove static overlay after 350ms total
            setTimeout(() => {
                staticOverlay.classList.remove('active');
            }, 350);
        });
    });
    
    window.switchCameraView = function(targetCam) {
        const normalizedCam = targetCam.replace('-', '').toLowerCase();
        const targetBtn = document.querySelector(`.cam-button[data-cam="${normalizedCam}"]`);
        if (targetBtn) {
            targetBtn.click();
        }
    };
}

/* ==========================================================================
   4. Music Box Mechanics (Winding & Countdown)
   ========================================================================== */
function initMusicBoxWinder() {
    const windBtns = document.querySelectorAll('.btn-wind-musicbox');
    const timerRings = document.querySelectorAll('.music-box-timer-ring');
    const pctLabels = document.querySelectorAll('.music-box-pct');

    // Circular progress SVG perimeter is 251.2
    const ringCircumference = 251.2;

    function setMusicBoxProgress(value) {
        musicBoxPct = Math.max(0, Math.min(100, value));
        
        // Update circular rings offset and colors
        const offset = ringCircumference - (musicBoxPct / 100) * ringCircumference;
        timerRings.forEach(ring => {
            ring.style.strokeDashoffset = offset;
            if (musicBoxPct < 25) {
                ring.style.stroke = '#ff0055';
            } else if (musicBoxPct < 50) {
                ring.style.stroke = '#facc15';
            } else {
                ring.style.stroke = '#00f3ff';
            }
        });
        
        pctLabels.forEach(label => {
            label.textContent = `${Math.floor(musicBoxPct)}%`;
        });

        // Global Warning Indicator update
        const warningIndicator = document.getElementById('music-box-warning');
        if (warningIndicator) {
            if (musicBoxPct <= 20 && musicBoxPct > 0 && !isGameOver && !isShiftWon) {
                warningIndicator.classList.remove('hidden', 'warning-orange');
            } else if (musicBoxPct <= 50 && musicBoxPct > 20 && !isGameOver && !isShiftWon) {
                warningIndicator.classList.remove('hidden');
                warningIndicator.classList.add('warning-orange');
            } else {
                warningIndicator.classList.add('hidden');
            }
        }

        // Trigger warning beep if low
        if (musicBoxPct <= 20 && Math.floor(musicBoxPct) % 5 === 0) {
            playBleepSound(400); // Alert sound
        }
    }

    // Expose setMusicBoxProgress globally so the drain interval can use it
    window.setMusicBoxProgress = setMusicBoxProgress;

    // Start winding on mousedown/touchstart
    function startWinding(e) {
        e.preventDefault();
        isWinding = true;
        windBtns.forEach(btn => {
            btn.classList.add('active');
        });
        
        clearInterval(windInterval);
        windInterval = setInterval(() => {
            if (musicBoxPct < 100) {
                setMusicBoxProgress(musicBoxPct + 4);
                playWindingTick();
            }
        }, 80);
    }

    // Stop winding on mouseup/touchend
    function stopWinding() {
        isWinding = false;
        windBtns.forEach(btn => {
            btn.classList.remove('active');
        });
        clearInterval(windInterval);
    }

    windBtns.forEach(btn => {
        btn.addEventListener('mousedown', startWinding);
        btn.addEventListener('touchstart', startWinding);
    });
    
    window.addEventListener('mouseup', stopWinding);
    window.addEventListener('touchend', stopWinding);
    
    // Auto-switch to CAM 02 when warning indicator is clicked
    const warningIndicator = document.getElementById('music-box-warning');
    if (warningIndicator) {
        warningIndicator.addEventListener('click', () => {
            if (window.switchCameraView) {
                window.switchCameraView('cam2');
            }
        });
    }

    // Toggle winder popup on button click
    const toggleWinderBtn = document.getElementById('btn-toggle-winder');
    const winderPopup = document.getElementById('music-box-popup');
    if (toggleWinderBtn && winderPopup) {
        toggleWinderBtn.addEventListener('click', () => {
            winderPopup.classList.toggle('active');
            toggleWinderBtn.classList.toggle('active');
            playBleepSound(400);
        });
    }

    // Core game ticking logic loop
    setMusicBoxProgress(100);
}

/* ==========================================================================
   5. Security Shift Survival Progression (12:00 AM -> 6:00 AM)
   ========================================================================== */
function startShiftSystem() {
    // Game loops reset
    musicBoxPct = 100;
    flashlightBattery = 100;
    gameHour = 12;
    gameMinutes = 0;
    isShiftWon = false;
    isGameOver = false;
    updateBatteryUI();

    // Toggle Special Access badge visibility
    const specialBadge = document.getElementById('special-access-badge');
    if (specialBadge) {
        if (isSpecialAccessMode) {
            specialBadge.style.display = 'flex';
        } else {
            specialBadge.style.display = 'none';
        }
    }

    // Reset curtains and stage lights for FNaF sequence
    const stageCurtains = document.querySelector('.stage-curtains');
    if (stageCurtains) {
        stageCurtains.classList.remove('open'); // start closed!
    }
    const stageWrapper = document.querySelector('.springtrap-cake-wrapper');
    if (stageWrapper) {
        stageWrapper.classList.add('lights-off'); // start dark!
    }
    const toggleLightsBtn = document.getElementById('btn-toggle-lights');
    const lightsLed = document.getElementById('lights-status-led');
    if (toggleLightsBtn && lightsLed) {
        toggleLightsBtn.classList.remove('active');
        lightsLed.className = 'switch-led red';
    }

    // Hide control buttons container during curtains sequence
    const feedActions = document.querySelector('.feed-actions');
    if (feedActions) {
        feedActions.classList.remove('visible'); // start hidden!
    }

    // Automatic curtain open sequence
    setTimeout(() => {
        const curtains = document.querySelector('.stage-curtains');
        if (curtains) {
            curtains.classList.add('open');
            playPulleySwooshSound();
            
            // Fade-in control switch panel after curtains slide open
            setTimeout(() => {
                if (feedActions) {
                    feedActions.classList.add('visible');
                }
            }, 1000);
        }
    }, 1200);

    // Reset map overlay to hidden on shift start
    const mapContainer = document.querySelector('.map-container');
    if (mapContainer) {
        mapContainer.classList.add('hidden');
    }
    const toggleBtn = document.getElementById('btn-toggle-map');
    if (toggleBtn) {
        const chevrons = toggleBtn.querySelectorAll('.chevron-arrow');
        chevrons.forEach(chevron => {
            chevron.textContent = '^';
        });
    }

    const hourWrapper = document.getElementById('monitor-hour-wrapper');
    if (hourWrapper) {
        hourWrapper.innerHTML = '<div class="monitor-hour-digit">12</div>';
        hourWrapper.style.transition = 'none';
        hourWrapper.style.transform = 'translateY(0)';
        hourWrapper.getBoundingClientRect(); // force reflow
        hourWrapper.style.transition = 'transform 0.5s cubic-bezier(0.77, 0, 0.175, 1)';
    }

    // Battery / Winding draining cycle (ticking every 100ms)
    clearInterval(drainInterval);
    drainInterval = setInterval(() => {
        if (isGameOver || isShiftWon) return;

        if (isSpecialAccessMode) {
            musicBoxPct = 100;
            flashlightBattery = 100;
            document.body.classList.remove('battery-dead');
            updateBatteryUI();
            if (window.setMusicBoxProgress) {
                window.setMusicBoxProgress(100);
            }
            return; // Skip drainage entirely in special access mode!
        }

        // Drain music box
        if (!isWinding && musicBoxPct > 0) {
            musicBoxPct -= (DRAIN_RATE * 0.1);
            if (musicBoxPct <= 0) {
                musicBoxPct = 0;
                triggerJumpscare('musicbox');
            }
            // Trigger UI update through exposed global progress setter
            if (window.setMusicBoxProgress) {
                window.setMusicBoxProgress(musicBoxPct);
            }
        }

        // Drain flashlight battery on movement OR if stage lights are ON
        let shouldDrain = false;
        let drainAmount = 0;
        
        if (isMouseMoving && flashlightBattery > 0) {
            shouldDrain = true;
            drainAmount += (BATTERY_DRAIN_RATE * 0.1);
        }
        
        const currentStageWrapper = document.querySelector('.springtrap-cake-wrapper');
        const isStageLightOn = currentStageWrapper && !currentStageWrapper.classList.contains('lights-off');
        if (isStageLightOn && flashlightBattery > 0) {
            shouldDrain = true;
            drainAmount += (0.8 * 0.1); // stage light drains 0.8% per second (fully in 125s)
        }
        
        if (shouldDrain) {
            flashlightBattery = Math.max(0, flashlightBattery - drainAmount);
            if (flashlightBattery <= 0) {
                flashlightBattery = 0;
                document.body.classList.add('battery-dead'); // Shuts down flashlight gradient
                
                // If battery is dead, force Stage Lights to turn OFF
                if (currentStageWrapper && !currentStageWrapper.classList.contains('lights-off')) {
                    currentStageWrapper.classList.add('lights-off');
                    const toggleLightsBtn = document.getElementById('btn-toggle-lights');
                    const lightsLed = document.getElementById('lights-status-led');
                    if (toggleLightsBtn && lightsLed) {
                        toggleLightsBtn.classList.remove('active');
                        lightsLed.className = 'switch-led red';
                    }
                }
                
                // Trigger Springtrap jumpscare after 1.2s blackout
                setTimeout(() => {
                    if (!isGameOver && !isShiftWon) {
                        triggerJumpscare('power');
                    }
                }, 1200);
            }
            updateBatteryUI();
        }
    }, 100);

    // Game Hour ticking logic (Each Hour takes 40 seconds normally, 5 minutes in Special Access)
    const hourDuration = isSpecialAccessMode ? 300000 : 40000;
    clearInterval(gameClockInterval);
    gameClockInterval = setInterval(() => {
        if (isGameOver || isShiftWon) return;

        gameHour++;
        if (gameHour > 12) gameHour = 1;

        updateGameplayClock(gameHour);

        if (gameHour === 6) {
            triggerVictory();
        }
    }, hourDuration);
}

function updateGameplayClock(newHour) {
    const wrapper = document.getElementById('monitor-hour-wrapper');
    if (!wrapper) return;
    
    const currentDigitDiv = wrapper.firstElementChild;
    const currentHourText = currentDigitDiv ? currentDigitDiv.textContent.trim() : '';
    if (currentHourText === String(newHour)) return;
    
    const newDigitDiv = document.createElement('div');
    newDigitDiv.className = 'monitor-hour-digit';
    newDigitDiv.textContent = newHour;
    wrapper.appendChild(newDigitDiv);
    
    // Force reflow
    wrapper.getBoundingClientRect();
    
    // Slide up by 1.2em
    wrapper.style.transform = 'translateY(-1.2em)';
    
    setTimeout(() => {
        if (wrapper.firstElementChild && wrapper.children.length > 1) {
            wrapper.removeChild(wrapper.firstElementChild);
        }
        wrapper.style.transition = 'none';
        wrapper.style.transform = 'translateY(0)';
        wrapper.getBoundingClientRect(); // force reflow
        wrapper.style.transition = 'transform 0.5s cubic-bezier(0.77, 0, 0.175, 1)';
    }, 500);

    const retroClockTime = document.getElementById('retro-clock-time');
    if (retroClockTime) {
        retroClockTime.textContent = `${newHour}:00 AM`;
    }
}

/* ==========================================================================
   6. Jumpscare & Game Over Routine
   ========================================================================== */
function triggerJumpscare(reason = 'musicbox') {
    if (isSpecialAccessMode) return;
    isGameOver = true;
    clearInterval(drainInterval);
    clearInterval(gameClockInterval);
    stopAmbientHum();

    // Stop waltz audio
    if (isPlaying) {
        togglePlayback();
    }

    // Play scary animatronic scream/screech sound
    playScreechSound();

    // Toggle different animatronic graphic and text details
    const foxyGraphic = document.getElementById('foxy-jumpscare');
    const owlGraphic = document.getElementById('owl-jumpscare');
    const jTitle = document.getElementById('jumpscare-title');
    const jSub = document.getElementById('jumpscare-subtitle');

    if (reason === 'power') {
        if (foxyGraphic) foxyGraphic.classList.add('hidden');
        if (owlGraphic) owlGraphic.classList.remove('hidden');
        if (jTitle) jTitle.textContent = 'SYSTEM POWER FAILURE!!!';
        if (jSub) jSub.textContent = 'The power grid depleted to 0%, and the mechanical Owl swooped in! ⚡🦉💀';
    } else {
        // default: musicbox
        if (owlGraphic) owlGraphic.classList.add('hidden');
        if (foxyGraphic) foxyGraphic.classList.remove('hidden');
        if (jTitle) jTitle.textContent = 'HAPPY BIRTHDAY SOFIU!!!';
        if (jSub) jSub.textContent = 'The music box ran out, but the party must go on! 🎈🍰✨';
    }

    // Visual elements flash
    const jumpscareOverlay = document.getElementById('jumpscare-overlay');
    if (jumpscareOverlay) {
        jumpscareOverlay.classList.remove('hidden');
    }

    // Reset button hook
    const resetBtn = document.getElementById('btn-jumpscare-reset');
    resetBtn.onclick = () => {
        playBleepSound(400);
        jumpscareOverlay.classList.add('hidden');
        
        // Reset and start new shift
        startShiftSystem();
    };
}

/* ==========================================================================
   7. 6:00 AM Shift Victory Screen
   ========================================================================== */
function triggerVictory() {
    isShiftWon = true;
    clearInterval(drainInterval);
    clearInterval(gameClockInterval);
    stopAmbientHum();

    if (isPlaying) {
        togglePlayback();
    }

    // Get clock roll transition overlay elements
    const clockRollOverlay = document.getElementById('clock-roll-overlay');
    const clockRollDate = document.getElementById('clock-roll-date');
    const hourWrapper = document.getElementById('hour-scroll-wrapper');
    const ampmLabel = document.getElementById('clock-ampm');
    const clockTimeContainer = document.querySelector('.clock-roll-time');

    if (clockRollOverlay && clockRollDate && hourWrapper && ampmLabel && clockTimeContainer) {
        // Setup clock roll overlay for 5:00 AM to 6:00 AM transition
        hourWrapper.style.transition = 'none';
        hourWrapper.innerHTML = `
            <div class="hour-digit">5</div>
            <div class="hour-digit">6</div>
        `;
        hourWrapper.style.transform = 'translateY(0)';
        hourWrapper.getBoundingClientRect(); // force reflow
        hourWrapper.style.transition = 'transform 1.2s cubic-bezier(0.77, 0, 0.175, 1)';
        clockRollDate.textContent = 'JULY 4TH';
        ampmLabel.textContent = 'AM';
        clockRollDate.classList.remove('midnight-flash');
        clockTimeContainer.classList.remove('midnight-flash');

        // Fade in the clock roll transition overlay
        clockRollOverlay.classList.add('active');
        playBleepSound(300);

        // Wait 0.8s for fade-in to complete
        setTimeout(() => {
            playClockTick();
            
            // Slide digits to reveal '6' (takes 1.2s)
            hourWrapper.style.transform = 'translateY(-120px)';

            // Halfway through the slide, tick again
            setTimeout(() => {
                playClockTick();
            }, 600);

            // Strike 6:00 AM at the end of the slide
            setTimeout(() => {
                playVictoryChime();

                // Flash indicators green/cyan to celebrate
                clockRollDate.classList.add('midnight-flash');
                clockTimeContainer.classList.add('midnight-flash');

                // Shake screen to simulate victory thud
                document.body.classList.add('screen-shake');
                setTimeout(() => {
                    document.body.classList.remove('screen-shake');
                }, 400);

                // Hold the 6:00 AM victory screen for 2.5s before showing the final modal
                setTimeout(() => {
                    clockRollOverlay.classList.remove('active');
                    triggerConfettiExplosion();
                    showVictoryOverlay();
                }, 2500);
            }, 1200);
        }, 800);
    } else {
        // Fallback victory if overlay elements are missing
        triggerConfettiExplosion();
        playVictoryChime();
        showVictoryOverlay();
    }
}

function showVictoryOverlay() {
    const victoryOverlay = document.createElement('div');
    victoryOverlay.className = 'jumpscare-overlay';
    victoryOverlay.style.background = 'radial-gradient(circle, #0d0c14 0%, #030306 100%)';
    victoryOverlay.innerHTML = `
        <div class="jumpscare-text" style="animation: none;">
            <h2 style="font-size: 5rem; color: #39ff14; text-shadow: 0 0 20px rgba(57, 255, 20, 0.6); animation: flash 1s infinite alternate;">6:00 AM</h2>
            <div style="font-family: 'Share Tech Mono', monospace; font-size: 2.2rem; margin: 20px 0; color: #fff; letter-spacing: 2px;">
                COMPLETED NIGHT 20
            </div>
            <div style="font-family: 'Great Vibes', cursive; font-size: 3rem; color: #00f3ff; text-shadow: 0 0 10px rgba(0, 243, 255, 0.5); margin-bottom: 30px;">
                Happy 20th Birthday, my Sofiu! ✨🌸🎈
            </div>
            <p style="color: #6b7280; max-width: 500px; margin: 0 auto 30px auto; font-size: 0.95rem; line-height: 1.5;">
                You survived the night and completed the system configuration. The entire venue is unlocked for your twenties chapter.
            </p>
            <button class="btn btn-primary" id="btn-victory-restart" style="background-color:#39ff14; border-color:#39ff14; color:#000; box-shadow: 0 0 15px rgba(57,255,20,0.5);">
                <i class="fa-solid fa-rotate-right"></i> ACCESS DASHBOARD SYSTEM
            </button>
        </div>
    `;

    document.body.appendChild(victoryOverlay);

    const restartBtn = victoryOverlay.querySelector('#btn-victory-restart');
    restartBtn.addEventListener('click', () => {
        playBleepSound(400);
        document.body.removeChild(victoryOverlay);
        startShiftSystem();
    });
}

/* ==========================================================================
   8. Audio Synthesis Engine (Web Audio API)
   ========================================================================== */
function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)({
            latencyCategory: 'playback'
        });
    }
}

function stopAmbientHum() {
    if (humOsc) {
        try { humOsc.stop(); humOsc.disconnect(); } catch(e){}
        humOsc = null;
    }
    if (humOsc2) {
        try { humOsc2.stop(); humOsc2.disconnect(); } catch(e){}
        humOsc2 = null;
    }
    if (humGain) {
        try { humGain.disconnect(); } catch(e){}
        humGain = null;
    }
}

// Low drone background hum
function startAmbientHum() {
    if (!audioCtx) return;
    stopAmbientHum(); // Clean up previous oscillators to prevent memory leak stacking!
    try {
        // Double oscillator hum
        humOsc = audioCtx.createOscillator();
        humOsc2 = audioCtx.createOscillator();
        humGain = audioCtx.createGain();
        
        humOsc.type = 'sawtooth';
        humOsc.frequency.setValueAtTime(55, audioCtx.currentTime); // 55Hz Low A
        
        humOsc2.type = 'sine';
        humOsc2.frequency.setValueAtTime(56.5, audioCtx.currentTime); // slight detune
        
        // Steep low-pass filter to remove buzzer frequencies
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(75, audioCtx.currentTime);
        
        humGain.gain.setValueAtTime(0.2, audioCtx.currentTime); // soft volume hum
        
        humOsc.connect(filter);
        humOsc2.connect(filter);
        filter.connect(humGain);
        humGain.connect(audioCtx.destination);
        
        humOsc.start();
        humOsc2.start();
    } catch (e) {
        console.error("Hum Synthesizer failed to start", e);
    }
}

// Clock tick sound synthesis
function playClockTick() {
    if (!audioCtx) return;
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1000, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.03, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.02);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.03);
    } catch (e) {}
}

// Detuned metallic bell chime synthesis
function playClockChime() {
    if (!audioCtx) return;
    try {
        const time = audioCtx.currentTime;
        const frequencies = [110, 165, 220, 330, 440];
        const gains = [0.20, 0.12, 0.08, 0.04, 0.01];
        
        frequencies.forEach((freq, idx) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, time);
            
            gain.gain.setValueAtTime(gains[idx], time);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + 2.0);
            
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start();
            osc.stop(time + 2.1);
        });
    } catch (e) {}
}

// Visual static white noise sweep
function playStaticSound(duration = 0.3) {
    if (!audioCtx) return;
    try {
        const bufferSize = audioCtx.sampleRate * duration;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        
        // Generate white noise with lower-frequency modeling and tape crackle
        for (let i = 0; i < bufferSize; i++) {
            let val = Math.random() * 2 - 1;
            if (i > 0) {
                // Apply a simple first-order lowpass filter in-loop to make the noise warmer
                val = 0.65 * val + 0.35 * data[i - 1];
            }
            // Occasional click/pop impulse
            if (Math.random() < 0.0008) {
                val += (Math.random() > 0.5 ? 0.95 : -0.95);
            }
            data[i] = val;
        }
        
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        
        // Lowpass at 3500Hz cuts the harsh metallic hiss
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 3500;
        
        // Highpass at 75Hz cuts sub-bass rumble
        const hpFilter = audioCtx.createBiquadFilter();
        hpFilter.type = 'highpass';
        hpFilter.frequency.value = 75;
        
        const gainNode = audioCtx.createGain();
        // Crank up the volume to feel punchy and clear
        gainNode.gain.setValueAtTime(0.24, audioCtx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.18, audioCtx.currentTime + duration - 0.08);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        
        noise.connect(filter);
        filter.connect(hpFilter);
        hpFilter.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        noise.start();
    } catch(e) {}
}

// Mechanical crank ticks when winding the box
function playWindingTick() {
    if (!audioCtx) return;
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 0.05);
        
        gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.06);
    } catch (e) {}
}

// Synthesize alarm static jump screech sound (FNAF realistic Foxy screech)
function playSynthScreech() {
    initAudio();
    if (!audioCtx || audioCtx.state === 'suspended') return;
    try {
        const time = audioCtx.currentTime;
        const duration = 1.6;
        
        // Main loud screech gain node
        const mainGain = audioCtx.createGain();
        mainGain.gain.setValueAtTime(0.5, time);
        mainGain.gain.exponentialRampToValueAtTime(0.001, time + duration);
        mainGain.connect(audioCtx.destination);
        
        // 1. Heavy distorted sub-roar (oscillator)
        const subOsc = audioCtx.createOscillator();
        subOsc.type = 'sawtooth';
        subOsc.frequency.setValueAtTime(110, time);
        subOsc.frequency.linearRampToValueAtTime(45, time + 0.5);
        subOsc.frequency.linearRampToValueAtTime(30, time + duration);
        
        // Distort the sub oscillator using a wave shaper node
        const dist = audioCtx.createWaveShaper();
        const makeDistortionCurve = (amount) => {
            const k = typeof amount === 'number' ? amount : 50;
            const n_samples = 44100;
            const curve = new Float32Array(n_samples);
            const deg = Math.PI / 180;
            for (let i = 0; i < n_samples; ++i) {
                const x = (i * 2) / n_samples - 1;
                curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
            }
            return curve;
        };
        dist.curve = makeDistortionCurve(100);
        dist.oversample = '4x';
        
        subOsc.connect(dist);
        dist.connect(mainGain);
        
        // 2. High-frequency metallic buzzer screech (FM synth pair)
        const carrier = audioCtx.createOscillator();
        const modulator = audioCtx.createOscillator();
        const modGain = audioCtx.createGain();
        
        carrier.type = 'sawtooth';
        carrier.frequency.setValueAtTime(1600, time);
        carrier.frequency.exponentialRampToValueAtTime(850, time + 0.6);
        carrier.frequency.linearRampToValueAtTime(300, time + duration);
        
        modulator.type = 'sawtooth';
        modulator.frequency.setValueAtTime(65, time); // FM LFO freq creates aggressive rasping screeches
        modGain.gain.setValueAtTime(500, time);
        modGain.gain.exponentialRampToValueAtTime(10, time + duration);
        
        modulator.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(mainGain);
        
        // 3. Harsh compressor/static noise sweep
        const bufferSize = audioCtx.sampleRate * duration;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(1500, time);
        filter.frequency.linearRampToValueAtTime(600, time + duration);
        
        noise.connect(filter);
        filter.connect(mainGain);
        
        // Start all sources
        subOsc.start(time);
        carrier.start(time);
        modulator.start(time);
        noise.start(time);
        
        // Stop all sources
        subOsc.stop(time + duration);
        carrier.stop(time + duration);
        modulator.stop(time + duration);
        noise.stop(time + duration);
    } catch(e) {}
}

function playScreechSound() {
    try {
        defaultScreechAudio.currentTime = 0;
        defaultScreechAudio.play().catch(e => {
            playSynthScreech();
        });
    } catch (err) {
        playSynthScreech();
    }
}

// Hour chime or victory grandfather clock ring
function playVictoryChime() {
    if (!audioCtx) return;
    try {
        const time = audioCtx.currentTime;
        // Chime notes represent Grandfather clock chime sequence
        const chimeNotes = [392.00, 523.25, 440.00, 261.63]; // G4, C5, A4, C4 waltz
        
        chimeNotes.forEach((freq, i) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            const noteDelay = i * 0.7;
            
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, time + noteDelay);
            
            // Add rich harmonics
            const oscHarmonic = audioCtx.createOscillator();
            oscHarmonic.type = 'triangle';
            oscHarmonic.frequency.setValueAtTime(freq * 2, time + noteDelay);
            
            gain.gain.setValueAtTime(0, time + noteDelay);
            gain.gain.linearRampToValueAtTime(0.15, time + noteDelay + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, time + noteDelay + 1.2);
            
            osc.connect(gain);
            oscHarmonic.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.start(time + noteDelay);
            oscHarmonic.start(time + noteDelay);
            
            osc.stop(time + noteDelay + 1.4);
            oscHarmonic.stop(time + noteDelay + 1.4);
        });
        
        // Children cheering cheering clip synthesized fallback has been removed per request
    } catch(e) {}
}

// Synthesize children cheering "Yay!" sound from FNAF
function playFnafCheerSound() {
    if (!audioCtx) return;
    try {
        const time = audioCtx.currentTime;
        const duration = 2.2;
        
        // 1. Noise Generator for crowd breath/hiss
        const bufferSize = audioCtx.sampleRate * duration;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        
        const noiseFilter = audioCtx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.setValueAtTime(1000, time);
        noiseFilter.frequency.exponentialRampToValueAtTime(1200, time + 0.3);
        noiseFilter.frequency.exponentialRampToValueAtTime(700, time + duration);
        noiseFilter.Q.setValueAtTime(1.0, time);
        
        const noiseGain = audioCtx.createGain();
        noiseGain.gain.setValueAtTime(0, time);
        noiseGain.gain.linearRampToValueAtTime(0.12, time + 0.1);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, time + duration);
        
        noise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(audioCtx.destination);
        
        // 2. Synthesize detuned kids cheering/screaming voices (triangle and sine waves)
        const voices = [450, 520, 600, 680, 750, 850];
        voices.forEach((baseFreq, index) => {
            const osc = audioCtx.createOscillator();
            const voiceGain = audioCtx.createGain();
            
            osc.type = index % 2 === 0 ? 'triangle' : 'sine';
            
            // "Yay!" frequency sweep: jump up then fade down
            osc.frequency.setValueAtTime(baseFreq, time);
            osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.35, time + 0.25);
            osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, time + duration - 0.2);
            
            // Vibrato for natural vocal wavering
            const vibrato = audioCtx.createOscillator();
            const vibratoGain = audioCtx.createGain();
            vibrato.frequency.setValueAtTime(8 + Math.random() * 4, time);
            vibratoGain.gain.setValueAtTime(12, time);
            vibrato.connect(vibratoGain);
            vibratoGain.connect(osc.frequency);
            
            voiceGain.gain.setValueAtTime(0, time);
            voiceGain.gain.linearRampToValueAtTime(0.045, time + 0.08 + (Math.random() * 0.04));
            voiceGain.gain.exponentialRampToValueAtTime(0.001, time + duration - (Math.random() * 0.15));
            
            const vFilter = audioCtx.createBiquadFilter();
            vFilter.type = 'bandpass';
            vFilter.frequency.setValueAtTime(baseFreq * 1.4, time);
            vFilter.Q.setValueAtTime(2.5, time);
            
            osc.connect(vFilter);
            vFilter.connect(voiceGain);
            voiceGain.connect(audioCtx.destination);
            
            vibrato.start(time);
            osc.start(time);
            vibrato.stop(time + duration);
            osc.stop(time + duration);
        });
        
        noise.start(time);
        noise.stop(time + duration);
    } catch(e) {}
}

// Mechanical music box physical synth notes
function playMusicBoxNote(freq, time, duration) {
    if (!audioCtx) return;
    try {
        // Physical Pluck click spike
        const clickOsc = audioCtx.createOscillator();
        const clickGain = audioCtx.createGain();
        clickOsc.type = 'triangle';
        clickOsc.frequency.setValueAtTime(1200, time);
        clickGain.gain.setValueAtTime(0.015, time);
        clickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.02);
        clickOsc.connect(clickGain);
        clickGain.connect(audioCtx.destination);
        clickOsc.start(time);
        clickOsc.stop(time + 0.03);
        
        // Primary Bell Tone
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * 2, time); // High music box octave
        
        // Add frequency vibrato mod
        const vibrato = audioCtx.createOscillator();
        const vibratoGain = audioCtx.createGain();
        vibrato.frequency.setValueAtTime(7, time);
        vibratoGain.gain.setValueAtTime(5, time);
        vibrato.connect(vibratoGain);
        vibratoGain.connect(osc.frequency);
        vibrato.start(time);
        vibrato.stop(time + duration);
        
        gainNode.gain.setValueAtTime(0, time);
        gainNode.gain.linearRampToValueAtTime(0.16, time + 0.01);
        gainNode.gain.exponentialRampToValueAtTime(0.001, time + duration);
        
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2600, time);
        
        osc.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.start(time);
        osc.stop(time + duration);
    } catch(e) {}
}

// Bleeps and clicks for button ticks
function playBleepSound(freq = 440) {
    initAudio();
    if (!audioCtx || audioCtx.state === 'suspended') return;
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        
        gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
    } catch (e) {}
}

// Confetti fanfare note triggers
function playMelody(fanfare = false) {
    initAudio();
    if (!audioCtx || audioCtx.state === 'suspended') return;
    try {
        const tempo = 125;
        const noteDuration = 60 / tempo;
        
        const notes = fanfare 
            ? [523.25, 523.25, 523.25, 659.25, 587.33, 659.25, 698.46, 783.99] // C, C, C, E, D, E, F, G
            : [349.23, 440.00, 523.25]; // quick chime
        
        notes.forEach((freq, i) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            const delay = fanfare ? i * noteDuration * 0.4 : i * 0.1;
            
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, audioCtx.currentTime + delay);
            
            gain.gain.setValueAtTime(0, audioCtx.currentTime + delay);
            gain.gain.linearRampToValueAtTime(0.08, audioCtx.currentTime + delay + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + delay + noteDuration * 0.7);
            
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.start(audioCtx.currentTime + delay);
            osc.stop(audioCtx.currentTime + delay + noteDuration);
        });
    } catch (e) {}
}

/* ==========================================================================
   9. Custom Synth & Music Player (Waltz Sequence)
   ========================================================================== */
function initMusicBoxPlayer() {
    const playPauseBtn = document.getElementById('pizza-play-pause-btn');
    const playIcon = document.getElementById('pizza-play-icon');
    const pauseIcon = document.getElementById('pizza-pause-icon');
    const prevBtn = document.getElementById('pizza-prev-btn');
    const nextBtn = document.getElementById('pizza-next-btn');
    const playerLabel = document.getElementById('pizza-player-label');
    const trackLabel = document.getElementById('pizza-track-label');
    
    // Slider elements
    const sliderFill = document.getElementById('pizza-progress-fill');
    const sliderHandle = document.getElementById('pizza-progress-handle');
    const sliderHitbox = document.getElementById('pizza-slider-hitbox');
    const progressTrack = document.getElementById('pizza-progress-track');
    const timeElapsed = document.getElementById('pizza-time-elapsed');
    const timeDuration = document.getElementById('pizza-time-duration');

    // Jaw elements from the poster (split jaw style)
    const jawBonnie = document.getElementById('jaw-bonnie');
    const jawChica = document.getElementById('jaw-chica');
    const jawFreddy = document.getElementById('jaw-freddy');
    const jawMangle = document.getElementById('jaw-mangle');

    // Puppet and Box elements
    const boxLidGroup = document.getElementById('box-lid-group');
    const puppetCharacter = document.getElementById('puppet-character');
    const puppetBobGroup = document.getElementById('puppet-bob-group');
    const freddyDeskPlushie = document.getElementById('freddy-desk-plushie');
    const freddyDeskHead = document.getElementById('freddy-desk-head');

    if (!playPauseBtn || !prevBtn || !nextBtn) return;

    let pizzaIsPlaying = false;
    let isDragging = false;
    
    // Lerping tracking variables for smooth mechanical mouth movement
    let currentShiftBonnie = 0;
    let currentShiftChica = 0;
    let currentShiftFreddy = 0;
    let currentShiftMangle = 0;
    let currentNodRotate = 0;
    let currentNodTranslateX = 0;
    let currentNodTranslateY = 0;

    // Web Audio and caching variables
    const decodedCache = {};
    let audioBuffer = null;
    let sourceNode = null;
    let startTime = 0;
    let offsetTime = 0;
    let loadingTrack = false;

    // Visualizer variables for jaw movement
    let analyserNode = null;
    let jawAnimFrame = null;

    // Display initial track name
    if (trackLabel) {
        trackLabel.textContent = "TRACK: " + localTracks[currentTrackIndex].name;
    }

    let puppetSequenceTimeout1 = null;
    let puppetSequenceTimeout2 = null;

    function updatePuppetBoxState() {
        if (puppetSequenceTimeout1) clearTimeout(puppetSequenceTimeout1);
        if (puppetSequenceTimeout2) clearTimeout(puppetSequenceTimeout2);

        if (pizzaIsPlaying) {
            // 1. Puppet retracts down into the box first
            if (puppetCharacter) {
                puppetCharacter.style.transform = 'translate(640px, 370px)';
            }
            if (puppetBobGroup) {
                puppetBobGroup.classList.remove('bobbing');
            }
            // 2. Lid swings shut after puppet is safe inside
            puppetSequenceTimeout1 = setTimeout(() => {
                if (pizzaIsPlaying && boxLidGroup) {
                    boxLidGroup.style.transform = 'rotate(0deg)';
                }
            }, 400);
        } else {
            // 1. Lid swings open first
            if (boxLidGroup) {
                boxLidGroup.style.transform = 'rotate(-115deg)';
            }
            // 2. Puppet emerges after the lid is out of the way
            puppetSequenceTimeout2 = setTimeout(() => {
                if (!pizzaIsPlaying) {
                    if (puppetCharacter) {
                        puppetCharacter.style.transform = 'translate(640px, 240px)';
                    }
                    if (puppetBobGroup) {
                        puppetBobGroup.classList.add('bobbing');
                    }
                }
            }, 500);
        }
    }

    async function getAudioBuffer(url) {
        if (decodedCache[url]) {
            return decodedCache[url];
        }
        let arrayBuffer;
        if (url.startsWith('indexeddb:')) {
            const fileName = url.substring('indexeddb:'.length);
            const blob = await getTrackBlobFromIndexedDB(fileName);
            arrayBuffer = await blob.arrayBuffer();
        } else {
            const response = await fetch(url);
            arrayBuffer = await response.arrayBuffer();
        }
        const buffer = await audioCtx.decodeAudioData(arrayBuffer);
        decodedCache[url] = buffer;
        return buffer;
    }

    async function loadAndPlayTrack(index, autoplay) {
        currentTrackIndex = index;
        updateTrackUI();
        
        const track = localTracks[currentTrackIndex];
        if (trackLabel) {
            trackLabel.textContent = "LOADING: " + track.name;
        }
        
        loadingTrack = true;
        
        try {
            const buffer = await getAudioBuffer(track.path);
            if (currentTrackIndex !== index) return; // User skipped while downloading
            audioBuffer = buffer;
            
            if (trackLabel) {
                trackLabel.textContent = "TRACK: " + track.name;
            }
            
            if (autoplay) {
                pizzaIsPlaying = true;
                if (playIcon) playIcon.style.display = 'none';
                if (pauseIcon) pauseIcon.style.display = 'block';
                if (playerLabel) playerLabel.textContent = 'PAUSE';
                
                playBufferSource(0);
                setupJawAnimation();
                updatePuppetBoxState();
            } else {
                if (timeDuration) {
                    timeDuration.textContent = formatTime(audioBuffer.duration);
                }
            }
        } catch (err) {
            console.error("Error loading track:", err);
            if (trackLabel) {
                trackLabel.textContent = "ERROR LOADING SONG";
            }
        } finally {
            loadingTrack = false;
        }
    }

    function playBufferSource(offset) {
        if (!audioBuffer) return;
        
        stopBufferSource();
        
        if (!audioCtx) {
            initAudio();
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }

        setupAnalyser();

        sourceNode = audioCtx.createBufferSource();
        sourceNode.buffer = audioBuffer;
        sourceNode.connect(analyserNode);
        
        offsetTime = offset;
        startTime = audioCtx.currentTime - offsetTime;
        
        sourceNode.start(0, offsetTime);
        
        sourceNode.onended = () => {
            // Reached natural end of song (not stopped by hand)
            if (pizzaIsPlaying && sourceNode) {
                const elapsed = audioCtx.currentTime - startTime;
                if (Math.abs(elapsed - audioBuffer.duration) < 0.5) {
                    playNextTrack();
                }
            }
        };
    }

    function stopBufferSource() {
        if (sourceNode) {
            try {
                sourceNode.onended = null;
                sourceNode.stop();
            } catch (e) {}
            sourceNode = null;
        }
    }

    function setupAnalyser() {
        if (!analyserNode) {
            analyserNode = audioCtx.createAnalyser();
            analyserNode.fftSize = 64;
            analyserNode.connect(audioCtx.destination);
        }
    }

    function playNextTrack() {
        const nextIndex = (currentTrackIndex + 1) % localTracks.length;
        offsetTime = 0;
        stopBufferSource();
        loadAndPlayTrack(nextIndex, true);
    }

    function playPrevTrack() {
        const prevIndex = (currentTrackIndex - 1 + localTracks.length) % localTracks.length;
        offsetTime = 0;
        stopBufferSource();
        loadAndPlayTrack(prevIndex, true);
    }

    function formatTime(seconds) {
        if (isNaN(seconds) || !isFinite(seconds)) return "0:00";
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }

    function updateTrackUI() {
        if (trackLabel) {
            trackLabel.textContent = "TRACK: " + localTracks[currentTrackIndex].name;
        }
        // Reset slider UI
        if (sliderFill) sliderFill.setAttribute('x2', 330);
        if (sliderHandle) sliderHandle.setAttribute('cx', 330);
        if (timeElapsed) timeElapsed.textContent = "0:00";
        if (timeDuration) timeDuration.textContent = "0:00";
    }

    function updateProgressBar() {
        if (isDragging) return; // Don't fight the user's drag!
        if (!audioBuffer || isNaN(audioBuffer.duration) || !sliderFill || !sliderHandle) return;
        
        const currentVal = pizzaIsPlaying ? (audioCtx.currentTime - startTime) : offsetTime;
        const pct = Math.max(0, Math.min(1, currentVal / audioBuffer.duration));
        
        const startX = 330;
        const endX = 510;
        const currentX = startX + pct * (endX - startX);
        sliderFill.setAttribute('x2', currentX);
        sliderHandle.setAttribute('cx', currentX);

        // Update elapsed and total duration time labels
        if (timeElapsed) {
            timeElapsed.textContent = formatTime(currentVal);
        }
        if (timeDuration) {
            timeDuration.textContent = formatTime(audioBuffer.duration);
        }
    }

    function setupJawAnimation() {
        if (!audioCtx) {
            initAudio();
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
        setupAnalyser();
        
        if (analyserNode && !jawAnimFrame) {
            animateJaws();
        }
    }

    function animateJaws() {
        if (!pizzaIsPlaying) {
            // Close jaws smoothly and reset tracking variables
            currentShiftBonnie = 0;
            currentShiftChica = 0;
            currentShiftFreddy = 0;
            currentShiftMangle = 0;
            currentNodRotate = 0;
            currentNodTranslateX = 0;
            currentNodTranslateY = 0;
            if (jawBonnie) jawBonnie.style.transform = 'translateY(0px) rotate(0deg)';
            if (jawChica) jawChica.style.transform = 'translateY(0px) rotate(0deg)';
            if (jawFreddy) jawFreddy.style.transform = 'translateY(0px) rotate(0deg)';
            if (jawMangle) jawMangle.style.transform = 'translateY(0px) rotate(0deg)';
            if (freddyDeskPlushie) {
                freddyDeskPlushie.style.transform = 'translate(230px, 290px) scale(0.95) rotate(0deg)';
                freddyDeskPlushie.classList.add('twitching');
            }
            if (freddyDeskHead) {
                freddyDeskHead.style.transform = 'translate(0px, 0px) scale(1, 1) rotate(0deg)';
            }
            jawAnimFrame = null;
            return;
        }

        const bufferLength = analyserNode.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        analyserNode.getByteFrequencyData(dataArray);

        // Low frequencies (bass bins 0-3) for Toy Bonnie and Freddy Plushie nod
        let lowFreqSum = 0;
        for (let i = 0; i < 4; i++) {
            lowFreqSum += dataArray[i] || 0;
        }
        const lowFreqAvg = lowFreqSum / 4;

        // Mid frequencies (bins 4-12) for Chica
        let midFreqSum = 0;
        for (let i = 4; i < 12; i++) {
            midFreqSum += dataArray[i] || 0;
        }
        const midFreqAvg = midFreqSum / 8;

        // Combined Low-Mid frequencies for Freddy
        const freddyAvg = (lowFreqAvg + midFreqAvg) / 2;

        // High frequencies (bins 12-24) for Mangle
        let highFreqSum = 0;
        for (let i = 12; i < 24; i++) {
            highFreqSum += dataArray[i] || 0;
        }
        const highFreqAvg = highFreqSum / 12;

        // Normalize intensities to [0, 1]
        const ampBonnie = lowFreqAvg > 24 ? (lowFreqAvg / 255) : 0;
        const ampChica = midFreqAvg > 24 ? (midFreqAvg / 255) : 0;
        const ampFreddy = freddyAvg > 24 ? (freddyAvg / 255) : 0;
        const ampMangle = highFreqAvg > 24 ? (highFreqAvg / 255) : 0;

        // Natural speech/singing open-close cycles modulated by frequency amplitude
        const targetShiftBonnie = ampBonnie > 0 ? ampBonnie * 5.5 * (Math.sin(Date.now() / 110) * 0.5 + 0.5) : 0;
        const targetShiftChica = ampChica > 0 ? ampChica * 5.5 * (Math.cos(Date.now() / 90) * 0.5 + 0.5) : 0;
        const targetShiftFreddy = ampFreddy > 0 ? ampFreddy * 6.0 * (Math.sin(Date.now() / 130) * 0.5 + 0.5) : 0;
        const targetShiftMangle = ampMangle > 0 ? ampMangle * 6.0 * (Math.cos(Date.now() / 80) * 0.5 + 0.5) : 0;

        // Multi-directional alternating nodding/tilting/swaying targets for the floor bear plushie
        const targetNodRotate = Math.sin(Date.now() / 220) * 12 * ampFreddy; // Alternating left/right tilt
        const targetNodTranslateX = Math.sin(Date.now() / 350) * 5 * ampFreddy; // Alternating left/right sway
        const targetNodTranslateY = Math.abs(Math.cos(Date.now() / 180)) * 6 * ampFreddy; // Rhythmical vertical nodding

        // Interpolate (lerp) values to simulate mechanical weight/inertia
        const lerpFactor = 0.18;
        currentShiftBonnie += (targetShiftBonnie - currentShiftBonnie) * lerpFactor;
        currentShiftChica += (targetShiftChica - currentShiftChica) * lerpFactor;
        currentShiftFreddy += (targetShiftFreddy - currentShiftFreddy) * lerpFactor;
        currentShiftMangle += (targetShiftMangle - currentShiftMangle) * lerpFactor;

        currentNodRotate += (targetNodRotate - currentNodRotate) * 0.15;
        currentNodTranslateX += (targetNodTranslateX - currentNodTranslateX) * 0.15;
        currentNodTranslateY += (targetNodTranslateY - currentNodTranslateY) * 0.15;
        const currentScaleY = 0.95 - (currentNodTranslateY / 6) * 0.08; // Slight squish down when nodding forward

        // Translate and pivot-rotate lower jaws around their hinges for realism
        if (jawBonnie) jawBonnie.style.transform = `translateY(${currentShiftBonnie}px) rotate(${currentShiftBonnie * 1.8}deg)`;
        if (jawChica) jawChica.style.transform = `translateY(${currentShiftChica}px) rotate(${currentShiftChica * 2.2}deg)`;
        if (jawFreddy) jawFreddy.style.transform = `translateY(${currentShiftFreddy}px) rotate(${currentShiftFreddy * 1.5}deg)`;
        if (jawMangle) jawMangle.style.transform = `translateY(${currentShiftMangle}px) rotate(${currentShiftMangle * 2.5}deg)`;
        
        // Nod/tilt/sway/squish only the bear head, keeping the base and shadow stationary
        if (freddyDeskHead) {
            const headScaleY = 1.0 - (currentNodTranslateY / 6) * 0.08;
            freddyDeskHead.style.transform = `translate(${currentNodTranslateX}px, ${currentNodTranslateY}px) scale(1, ${headScaleY}) rotate(${currentNodRotate}deg)`;
        }

        // Update progress bar at 60fps while playing for premium sliding animation
        updateProgressBar();

        jawAnimFrame = requestAnimationFrame(animateJaws);
    }

    function togglePlayback() {
        initAudio(); // Initialize web audio context
        
        if (pizzaIsPlaying) {
            pizzaIsPlaying = false;
            if (audioBuffer) {
                offsetTime = audioCtx.currentTime - startTime;
            }
            stopBufferSource();
            
            // UI Update
            if (playIcon) playIcon.style.display = 'block';
            if (pauseIcon) pauseIcon.style.display = 'none';
            if (playerLabel) playerLabel.textContent = 'PLAY';
            
            // Close jaws & update Puppet/Box state
            animateJaws();
            updatePuppetBoxState();
        } else {
            pizzaIsPlaying = true;
            
            // UI Update
            if (playIcon) playIcon.style.display = 'none';
            if (pauseIcon) pauseIcon.style.display = 'block';
            if (playerLabel) playerLabel.textContent = 'PAUSE';

            if (freddyDeskPlushie) {
                freddyDeskPlushie.classList.remove('twitching');
            }

            if (audioBuffer) {
                if (offsetTime >= audioBuffer.duration) {
                    offsetTime = 0;
                }
                playBufferSource(offsetTime);
                setupJawAnimation();
            } else {
                loadAndPlayTrack(currentTrackIndex, true);
            }
            updatePuppetBoxState();
        }
    }

    playPauseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        playBleepSound(450);
        togglePlayback();
    });

    prevBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        playBleepSound(350);
        playPrevTrack();
    });

    nextBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        playBleepSound(550);
        playNextTrack();
    });

    // Scrubber drag calculations
    function handleDrag(clientX) {
        if (!audioBuffer || isNaN(audioBuffer.duration) || !progressTrack) return 0;
        const rect = progressTrack.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        
        const startX = 330;
        const endX = 510;
        const currentX = startX + pct * (endX - startX);
        if (sliderFill) sliderFill.setAttribute('x2', currentX);
        if (sliderHandle) sliderHandle.setAttribute('cx', currentX);
        
        // Update elapsed time live during drag
        if (timeElapsed) {
            const dragTime = pct * audioBuffer.duration;
            timeElapsed.textContent = formatTime(dragTime);
        }
        if (timeDuration) {
            timeDuration.textContent = formatTime(audioBuffer.duration);
        }
        
        return pct;
    }

    // Scrubber click & drag events (Desktop)
    if (sliderHitbox) {
        sliderHitbox.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            if (!audioBuffer || isNaN(audioBuffer.duration)) return;
            isDragging = true;
            handleDrag(e.clientX);
        });
    }

    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        handleDrag(e.clientX);
    });

    window.addEventListener('mouseup', (e) => {
        if (!isDragging) return;
        isDragging = false;
        const pct = handleDrag(e.clientX);
        if (audioBuffer && !isNaN(audioBuffer.duration)) {
            const newOffset = pct * audioBuffer.duration;
            offsetTime = newOffset;
            if (pizzaIsPlaying) {
                playBufferSource(newOffset);
            } else {
                updateProgressBar();
            }
        }
        playBleepSound(420);
    });

    // Touch support (Mobile)
    if (sliderHitbox) {
        sliderHitbox.addEventListener('touchstart', (e) => {
            e.stopPropagation();
            if (!audioBuffer || isNaN(audioBuffer.duration)) return;
            isDragging = true;
            if (e.touches[0]) handleDrag(e.touches[0].clientX);
        });
    }

    window.addEventListener('touchmove', (e) => {
        if (!isDragging) return;
        if (e.touches[0]) handleDrag(e.touches[0].clientX);
    });

    window.addEventListener('touchend', (e) => {
        if (!isDragging) return;
        isDragging = false;
        if (e.changedTouches[0]) {
            const pct = handleDrag(e.changedTouches[0].clientX);
            if (audioBuffer && !isNaN(audioBuffer.duration)) {
                const newOffset = pct * audioBuffer.duration;
                offsetTime = newOffset;
                if (pizzaIsPlaying) {
                    playBufferSource(newOffset);
                } else {
                    updateProgressBar();
                }
            }
        }
        playBleepSound(420);
    });

    // Dummy togglePlayback exposure to keep main loop or other triggers safe
    window.togglePlayback = function() {
        if (pizzaIsPlaying) {
            togglePlayback();
        }
    };

    window.musicPlayer = {
        getTracks: () => localTracks,
        setTracks: (newTracks) => {
            localTracks = newTracks;
        },
        getCurrentIndex: () => currentTrackIndex,
        setCurrentIndex: (idx) => { currentTrackIndex = idx; },
        playTrack: (idx, autoplay) => {
            offsetTime = 0;
            stopBufferSource();
            loadAndPlayTrack(idx, autoplay);
        },
        stop: () => {
            pizzaIsPlaying = false;
            stopBufferSource();
            updatePuppetBoxState();
            // Reset UI play/pause icons
            const pizzaPlayIcon = document.getElementById('pizza-play-icon');
            const pizzaPauseIcon = document.getElementById('pizza-pause-icon');
            if (pizzaPlayIcon && pizzaPauseIcon) {
                pizzaPlayIcon.style.display = 'block';
                pizzaPauseIcon.style.display = 'none';
            }
        }
    };
}

/* ==========================================================================
   10. Wishes grid loader
   ========================================================================== */
function initWishesGrid() {
    const grid = document.getElementById('wish-grid-container');
    
    const wishes = [
        { title: "Pure Joy", icon: "fa-face-laugh-beam", desc: "May your heart be perpetually light and every single day offer you a brand new reason to smile." },
        { title: "Abundant Love", icon: "fa-heart", desc: "May you feel deeply cherished by everyone surrounding you, knowing you deserve the absolute best." },
        { title: "Good Health", icon: "fa-heart-pulse", desc: "Wishing you a strong mind, robust body, and high energy to live your twenties to the absolute fullest." },
        { title: "Bright Success", icon: "fa-trophy", desc: "May your academic, personal, and career milestones turn into rewarding realities this decade." },
        { title: "Unstoppable Growth", icon: "fa-seedling", desc: "May you welcome every lesson, challenge, and opportunity as a pathway to your higher self." },
        { title: "Wild Adventures", icon: "fa-compass", desc: "Explore new roads, wander through foreign paths, and write stories you will retell for a lifetime." },
        { title: "True Friendships", icon: "fa-user-group", desc: "Surround yourself with genuine, loyal friends who support, uplift, and validate your journey." },
        { title: "Inner Peace", icon: "fa-cloud", desc: "May your heart remain calm, serene, and grounded, regardless of the chaos in the outside world." },
        { title: "Brave Courage", icon: "fa-fire", desc: "Be bold enough to take large leaps of faith. The universe always rewards the brave, Sofiu." },
        { title: "Bright Laughter", icon: "fa-face-laugh-squint", desc: "May your laugh echo through corridors and lift the spirits of everyone lucky enough to hear it." },
        { title: "Infinite Creativity", icon: "fa-palette", desc: "Let your unique imagination run free, painting your universe with brilliant, lovely ideas." },
        { title: "Self-Confidence", icon: "fa-gem", desc: "Never forget that you are highly intelligent, immensely capable, and structurally irreplaceable." },
        { title: "Warm Memories", icon: "fa-box-archive", desc: "May your twenties be filled with sweet, nostalgic moments that you can look back on with fondness." },
        { title: "Radiant Kindness", icon: "fa-hand-holding-heart", desc: "Continue to be the gentle beacon of empathy that inspires people to live and treat others better." },
        { title: "Big Dreams", icon: "fa-rocket", desc: "May you always chase goals that set your soul on fire. Never settle for smaller visions." },
        { title: "Timeless Wisdom", icon: "fa-brain", desc: "Trust your gut, value your experiences, and walk ahead with alignment and high perspective." },
        { title: "Prosperity", icon: "fa-coins", desc: "May you welcome emotional, financial, and spiritual abundance at every corner of your life." },
        { title: "Beautiful Patience", icon: "fa-hourglass", desc: "May you trust the timing of your life, finding peace in the journey rather than just the destination." },
        { title: "Everyday Magic", icon: "fa-wand-magic-sparkles", desc: "May you have the rare vision to spot the magical miracles hidden in quiet, ordinary mornings." },
        { title: "Deep Self-Love", icon: "fa-face-smile-wink", desc: "Above all, recognize your own magic, treat yourself gently, and know how wonderful you truly are." }
    ];

    wishes.forEach((w, index) => {
        const card = document.createElement('div');
        card.className = 'flip-card';
        
        card.innerHTML = `
            <div class="flip-card-inner">
                <div class="flip-card-front">
                    <span class="flip-card-number">${index + 1}</span>
                    <span class="flip-card-icon"><i class="fa-solid fa-gift"></i></span>
                </div>
                <div class="flip-card-back">
                    <i class="fa-solid ${w.icon}"></i>
                    <h4 class="flip-card-title">${w.title}</h4>
                    <p class="flip-card-text">${w.desc}</p>
                </div>
            </div>
        `;
        
        card.addEventListener('click', () => {
            playBleepSound(450);
            card.classList.toggle('flipped');
        });
        
        grid.appendChild(card);
    });
}

/* ==========================================================================
   11. Virtual Cake Mechanics
   ========================================================================== */
function initCakeInteraction() {
    const candles = document.querySelectorAll('.candle');
    const blowBtn = document.getElementById('btn-blow-candles');
    let confettiFired = false;

    function checkCandles() {
        const activeCandles = document.querySelectorAll('.candle.active');
        if (activeCandles.length === 0 && !confettiFired) {
            triggerConfettiExplosion();
            blowBtn.innerHTML = `<i class="fa-solid fa-wand-magic"></i> Make a Wish!`;
            confettiFired = true;
        } else if (activeCandles.length > 0) {
            blowBtn.innerHTML = `<i class="fa-solid fa-wind"></i> Blow Out Candles`;
            confettiFired = false;
        }
    }

    candles.forEach(c => {
        c.addEventListener('click', (e) => {
            e.stopPropagation();
            c.classList.toggle('active');
            playBleepSound(c.classList.contains('active') ? 440 : 220);
            checkCandles();
        });
    });

    blowBtn.addEventListener('click', () => {
        const activeCandles = document.querySelectorAll('.candle.active');
        
        if (activeCandles.length > 0) {
            candles.forEach(c => c.classList.remove('active'));
            triggerConfettiExplosion();
            blowBtn.innerHTML = `<i class="fa-solid fa-rotate"></i> Relight Candles`;
            confettiFired = true;
        } else {
            candles.forEach(c => c.classList.add('active'));
            playBleepSound(330);
            blowBtn.innerHTML = `<i class="fa-solid fa-wind"></i> Blow Out Candles`;
            confettiFired = false;
        }
    });
}

function triggerConfettiExplosion() {
    if (candleSoundMode === 'cheer') {
        defaultBlowoutAudio.currentTime = 0;
        defaultBlowoutAudio.play().catch(e => {
            playFnafCheerSound();
        });
    } else if (candleSoundMode === 'fanfare') {
        playMelody(true);
    } else if (candleSoundMode === 'custom' && customBlowoutAudio) {
        customBlowoutAudio.currentTime = 0;
        customBlowoutAudio.play().catch(e => {});
    }
    const end = Date.now() + (2 * 1000);
    const colors = ['#00f3ff', '#39ff14', '#ff0055', '#ffffff'];

    (function frame() {
        confetti({
            particleCount: 6,
            angle: 60,
            spread: 55,
            origin: { x: 0 },
            colors: colors
        });
        confetti({
            particleCount: 6,
            angle: 120,
            spread: 55,
            origin: { x: 1 },
            colors: colors
        });

        if (Date.now() < end) {
            requestAnimationFrame(frame);
        }
    }());
}

/* ==========================================================================
   12. Compliment Jar Decoder
   ========================================================================== */
function initComplimentJar() {
    const cupcake = document.getElementById('cupcake-interactive');
    const cupcakeJumpGroup = document.getElementById('cupcake-jump-group');
    const btn = document.getElementById('btn-pull-compliment');
    const display = document.getElementById('compliment-text');
    
    const compliments = [
        "You are 20 years of pure, brilliant starlight, warming the hearts of everyone around you. ✨",
        "Your smile is a literal work of art, Sofiu. Never stop sharing its warmth with the world. 🌸",
        "As you turn twenty, may you always keep your beautiful sense of wonder and soft empathy. 🌿",
        "You have the rare kind of beauty that flows directly from an exceptionally kind and intelligent soul. 💎",
        "Wishing you a decade filled with endless laughter, extremely high dreams, and beautiful moments. 🌈",
        "You make turning 20 look absolutely magical and incredibly elegant. 👑",
        "Behind that gorgeous smile is one of the smartest and most talented people I have ever met. 🧠",
        "Every single day, you inspire the people around you to speak kinder, dream bigger, and love better. ❤️",
        "May this major milestone mark the start of your most exciting, happy, and prosperous chapter yet. 🗺️",
        "You are my absolute favorite reason to smile, Sofiu. Have a beautiful, glorious year! 🌻",
        "Your heart is a sanctuary of love. Thank you for always bringing so much peace. 🕊️",
        "To the girl with the universe in her eyes: may you achieve everything you set your mind to. 🪐"
    ];

    let lastIndex = -1;
    let currentPosIndex = 0; // Table 1 center foreground
    let isMoving = false;

    // Three table coordinates and scales
    const cupcakePositions = [
        { x: 330, y: 260, scale: 1.45 }, // Table 1 (Foreground Center)
        { x: 125, y: 190, scale: 0.75 }, // Table 2 (Left Background)
        { x: 535, y: 190, scale: 0.75 }  // Table 3 (Right Background)
    ];

    function getCompliment() {
        if (isGameOver || isShiftWon || isMoving) return;

        isMoving = true;

        // 1. Light up the candle flame and trigger jumping animation
        if (cupcake) {
            cupcake.classList.add('lit');
        }
        if (cupcakeJumpGroup) {
            cupcakeJumpGroup.classList.remove('cupcake-jumping');
            void cupcakeJumpGroup.offsetWidth; // Force reflow
            cupcakeJumpGroup.classList.add('cupcake-jumping');
            
            setTimeout(() => {
                cupcakeJumpGroup.classList.remove('cupcake-jumping');
            }, 500);
        }

        // 2. Play match strike / ignition sound
        playIgnitionSound();
        playBleepSound(400);

        // 3. Reveal the compliment text
        display.style.opacity = 0;
        setTimeout(() => {
            let index;
            do {
                index = Math.floor(Math.random() * compliments.length);
            } while (index === lastIndex);
            
            lastIndex = index;
            display.textContent = compliments[index];
            display.style.opacity = 1;
            
            confetti({
                particleCount: 15,
                spread: 40,
                origin: { y: 0.75, x: 0.5 },
                colors: ['#ff0055', '#cca518', '#00f3ff']
            });
        }, 250);

        // 4. Teleport to a different table after 4.0 seconds (gives user time to read the message and see the flame)
        setTimeout(() => {
            if (cupcake) {
                // Fade out
                cupcake.style.transition = 'opacity 0.25s ease';
                cupcake.style.opacity = '0';
                
                // Reset look offsets during teleportation
                resetCupcakeLook();
                
                setTimeout(() => {
                    // Pick a different table index
                    let nextPosIndex = currentPosIndex;
                    while (nextPosIndex === currentPosIndex) {
                        nextPosIndex = Math.floor(Math.random() * cupcakePositions.length);
                    }
                    currentPosIndex = nextPosIndex;
                    const newPos = cupcakePositions[currentPosIndex];
                    
                    // Move
                    cupcake.setAttribute('transform', `translate(${newPos.x}, ${newPos.y}) scale(${newPos.scale})`);
                    
                    // Extinguish candle flame
                    cupcake.classList.remove('lit');
                    
                    // Fade back in
                    cupcake.style.opacity = '1';
                    isMoving = false;
                }, 300);
            } else {
                isMoving = false;
            }
        }, 4000);
    }

    // Mouse tracking for eyes and face turning (head tracking)
    window.addEventListener('mousemove', (e) => {
        // Only track if we are on CAM 03, game is active, and cupcake is not teleporting
        if (currentCam !== 'cam3' || isGameOver || isShiftWon || isMoving) {
            resetCupcakeLook();
            return;
        }

        const rect = cupcake.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return; // not visible
        
        const cupcakeCenterX = rect.left + rect.width / 2;
        const cupcakeCenterY = rect.top + rect.height / 2;
        
        const dx = e.clientX - cupcakeCenterX;
        const dy = e.clientY - cupcakeCenterY;
        const distance = Math.sqrt(dx * dx + dy * dy) || 1;
        
        const limit = 220; // mouse distance range of tracking
        const factor = Math.min(distance / limit, 1);
        
        const maxEyeOffset = 2.2;  // max pupil offset
        const maxFaceOffset = 3.8; // max head turn offset
        
        const eyeX = (dx / distance) * maxEyeOffset * factor;
        const eyeY = (dy / distance) * maxEyeOffset * factor;
        
        const faceX = (dx / distance) * maxFaceOffset * factor;
        const faceY = (dy / distance) * maxFaceOffset * factor;
        
        const pupilL = document.getElementById('cupcake-eye-l');
        const pupilR = document.getElementById('cupcake-eye-r');
        const faceGroup = document.getElementById('cupcake-face-group');
        
        if (pupilL) pupilL.style.transform = `translate(${eyeX}px, ${eyeY}px)`;
        if (pupilR) pupilR.style.transform = `translate(${eyeX}px, ${eyeY}px)`;
        if (faceGroup) faceGroup.style.transform = `translate(${faceX}px, ${faceY}px)`;
    });

    function resetCupcakeLook() {
        const pupilL = document.getElementById('cupcake-eye-l');
        const pupilR = document.getElementById('cupcake-eye-r');
        const faceGroup = document.getElementById('cupcake-face-group');
        
        if (pupilL) pupilL.style.transform = '';
        if (pupilR) pupilR.style.transform = '';
        if (faceGroup) faceGroup.style.transform = '';
    }

    // Blinking logic
    function triggerCupcakeBlink() {
        const lidL = document.getElementById('cupcake-eyelid-l');
        const lidR = document.getElementById('cupcake-eyelid-r');
        if (lidL && lidR) {
            lidL.style.transform = 'scaleY(1)';
            lidR.style.transform = 'scaleY(1)';
            setTimeout(() => {
                lidL.style.transform = 'scaleY(0)';
                lidR.style.transform = 'scaleY(0)';
            }, 150);
        }
    }

    function startCupcakeBlinking() {
        function blinkRandomly() {
            if (isGameOver || isShiftWon) return;
            if (currentCam === 'cam3') {
                triggerCupcakeBlink();
            }
            const nextBlink = 2000 + Math.random() * 4000; // 2-6 seconds
            setTimeout(blinkRandomly, nextBlink);
        }
        blinkRandomly();
    }

    startCupcakeBlinking();

    if (cupcake) cupcake.addEventListener('click', getCompliment);
    if (btn) btn.addEventListener('click', getCompliment);
}

function playIgnitionSound() {
    try {
        initAudio();
        if (!audioCtx) return;
        
        const duration = 0.25;
        const sampleRate = audioCtx.sampleRate;
        const bufferSize = sampleRate * duration;
        const buffer = audioCtx.createBuffer(1, bufferSize, sampleRate);
        const data = buffer.getChannelData(0);
        
        // Generate white noise for match strike crackle
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        
        // Highpass filter sweeps down for ignition fizzle
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(3200, audioCtx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(1100, audioCtx.currentTime + duration);
        
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(audioCtx.destination);
        
        noise.start();
    } catch(e) {}
}

/* ==========================================================================
   13. Vector Polaroid Slides
   ========================================================================== */
function initPolaroidGallery() {
    const galleryItems = [
        {
            gradient: "linear-gradient(to bottom, #1d0030, #54003d, #85002f, #a35d00)",
            caption: "A beautiful moment in time... ✨",
            isSunset: true
        },
        {
            gradient: "linear-gradient(to bottom, #010108, #05051f, #0d0014)",
            caption: "Written in the stars... 🌟",
            isStars: true
        },
        {
            gradient: "linear-gradient(to bottom, #001205, #002213, #0a0d0d)",
            caption: "The aurora of your smile... 🌌",
            isAurora: true
        },
        {
            gradient: "linear-gradient(to bottom, #850012, #a34e00, #c7a400)",
            caption: "Every sunrise brings you joy... 🌅",
            isSunset: true
        },
        {
            gradient: "linear-gradient(to bottom, #2b0c4a, #44177c, #6c32c4)",
            caption: "You are my universe, Sofiu... 🪐",
            isStars: true
        }
    ];

    let currentIndex = 0;
    
    const illustration = document.getElementById('polaroid-illustration');
    const captionEl = document.querySelector('.polaroid-caption p');
    const indexEl = document.getElementById('polaroid-index');
    
    const prevBtn = document.getElementById('btn-prev-polaroid');
    const nextBtn = document.getElementById('btn-next-polaroid');

    if (!illustration || !captionEl || !indexEl || !prevBtn || !nextBtn) {
        return; // Guard to prevent crash if polaroid elements are removed
    }

    function updatePolaroid() {
        const item = galleryItems[currentIndex];
        illustration.innerHTML = '';
        
        const container = document.createElement('div');
        container.style.width = '100%';
        container.style.height = '100%';
        container.style.background = item.gradient;
        container.style.position = 'relative';
        container.style.overflow = 'hidden';
        
        if (item.isSunset) {
            const sun = document.createElement('div');
            sun.className = 'sun';
            sun.style.position = 'absolute';
            sun.style.width = '40px';
            sun.style.height = '40px';
            sun.style.borderRadius = '50%';
            sun.style.background = '#fef08a';
            sun.style.bottom = '30px';
            sun.style.left = '50%';
            sun.style.transform = 'translateX(-50%)';
            sun.style.boxShadow = '0 0 20px #facc15';
            container.appendChild(sun);
            
            const landscape = document.createElement('div');
            landscape.className = 'silhouette-landscape';
            container.appendChild(landscape);
        } else if (item.isStars) {
            for (let i = 0; i < 20; i++) {
                const star = document.createElement('div');
                star.style.position = 'absolute';
                star.style.width = `${Math.random() * 2 + 1}px`;
                star.style.height = star.style.width;
                star.style.background = '#ffffff';
                star.style.borderRadius = '50%';
                star.style.top = `${Math.random() * 70}%`;
                star.style.left = `${Math.random() * 100}%`;
                star.style.opacity = Math.random() * 0.8 + 0.2;
                container.appendChild(star);
            }
            
            const crescent = document.createElement('div');
            crescent.style.position = 'absolute';
            crescent.style.width = '20px';
            crescent.style.height = '20px';
            crescent.style.borderRadius = '50%';
            crescent.style.boxShadow = '-5px 5px 0 0 #fef08a';
            crescent.style.top = '20px';
            crescent.style.right = '20px';
            container.appendChild(crescent);
            
            const landscape = document.createElement('div');
            landscape.className = 'silhouette-landscape';
            container.appendChild(landscape);
        } else if (item.isAurora) {
            const aurora = document.createElement('div');
            aurora.style.position = 'absolute';
            aurora.style.width = '200%';
            aurora.style.height = '80px';
            aurora.style.background = 'linear-gradient(to right, transparent, rgba(57, 255, 20, 0.3), rgba(0, 243, 255, 0.3), transparent)';
            aurora.style.transform = 'rotate(-10deg) translateY(-20px)';
            aurora.style.filter = 'blur(12px)';
            aurora.style.top = '20px';
            container.appendChild(aurora);
            
            const landscape = document.createElement('div');
            landscape.className = 'silhouette-landscape';
            container.appendChild(landscape);
        }
        
        illustration.appendChild(container);
        captionEl.textContent = item.caption;
        indexEl.textContent = `${currentIndex + 1} / ${galleryItems.length}`;
        
        playBleepSound(400 + currentIndex * 20);
    }

    prevBtn.addEventListener('click', () => {
        currentIndex = (currentIndex - 1 + galleryItems.length) % galleryItems.length;
        updatePolaroid();
    });

    nextBtn.addEventListener('click', () => {
        currentIndex = (currentIndex + 1) % galleryItems.length;
        updatePolaroid();
    });
    
    // Initial paint
    updatePolaroid();
    
    window.addCustomPolaroid = function(dataUrl, caption) {
        galleryItems.push({
            gradient: `url(${dataUrl}) center/cover no-repeat`,
            caption: caption,
            isCustom: true
        });
        currentIndex = galleryItems.length - 1;
        updatePolaroid();
    };
}

/* ==========================================================================
   14. Decrypt Letter Modal
   ========================================================================== */
function initLetterModal() {
    const modal = document.getElementById('letter-modal');
    const openBtn = document.getElementById('btn-read-letter');
    const closeBtn = document.getElementById('btn-close-modal');

    openBtn.addEventListener('click', () => {
        modal.classList.add('active');
        playBleepSound(450);
        confetti({
            particleCount: 20,
            spread: 60,
            origin: { y: 0.65 }
        });
    });

    closeBtn.addEventListener('click', () => {
        modal.classList.remove('active');
        playBleepSound(300);
    });

    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.classList.remove('active');
            playBleepSound(300);
        }
    });
}

/* ==========================================================================
   15. System Calibration Settings
   ========================================================================== */
let candleSoundMode = 'cheer'; // Global configuration setting
let defaultBlowoutAudio = new Audio('fnaf_yay.mp4');
let defaultScreechAudio = new Audio('fnaf_screech.mp4');
let customShowstageAudioUrl = null;
let customShowstageAudio = null;
let customBlowoutAudioUrl = null;
let customBlowoutAudio = null;

function initCalibrationSettings() {
    const toggleBtn = document.getElementById('btn-settings-toggle');
    const closeBtn = document.getElementById('btn-close-settings');
    const modal = document.getElementById('settings-modal');
    
    // Toggle Modal
    toggleBtn.addEventListener('click', () => {
        playBleepSound(440);
        modal.classList.remove('hidden');
        renderSettingsPlaylist(); // Render playlist when modal is opened!
    });
    
    closeBtn.addEventListener('click', () => {
        playBleepSound(300);
        modal.classList.add('hidden');
    });
    
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            playBleepSound(300);
            modal.classList.add('hidden');
        }
    });

    // Dynamic Playlist renderer
    function renderSettingsPlaylist() {
        const listContainer = document.getElementById('settings-playlist-list');
        if (!listContainer) return;

        listContainer.innerHTML = '';

        if (localTracks.length === 0) {
            listContainer.innerHTML = '<div style="color: #888; font-style: italic; text-align: center; padding: 15px; font-family: \'Share Tech Mono\', monospace; font-size: 12px;">No songs in playlist.</div>';
            return;
        }

        localTracks.forEach((track, index) => {
            const isPlaying = index === currentTrackIndex;
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.alignItems = 'center';
            row.style.justifyContent = 'space-between';
            row.style.padding = '8px 10px';
            row.style.background = isPlaying ? 'rgba(0, 243, 255, 0.15)' : 'rgba(255, 255, 255, 0.05)';
            row.style.border = isPlaying ? '1.5px solid #00f3ff' : '1px solid #333';
            row.style.borderRadius = '4px';
            row.style.gap = '8px';

            row.innerHTML = `
                <div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px;">
                    <i class="fa-solid fa-music" style="color: ${isPlaying ? '#00f3ff' : '#888'}; font-size: 11px;"></i>
                    <span style="font-family: 'Share Tech Mono', monospace; font-weight: bold; font-size: 12px; color: ${isPlaying ? '#00f3ff' : '#fff'}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block;">
                        ${track.name}
                    </span>
                </div>
                <div style="display: flex; gap: 4px; flex-shrink: 0;">
                    <!-- Move Up Button -->
                    <button class="btn-playlist-up" data-index="${index}" ${index === 0 ? 'disabled' : ''} style="background: #222; border: 1.5px solid #444; color: #fff; padding: 3px 6px; border-radius: 3px; cursor: ${index === 0 ? 'default' : 'pointer'}; opacity: ${index === 0 ? 0.3 : 1}; font-size: 10px;">
                        <i class="fa-solid fa-arrow-up"></i>
                    </button>
                    <!-- Move Down Button -->
                    <button class="btn-playlist-down" data-index="${index}" ${index === localTracks.length - 1 ? 'disabled' : ''} style="background: #222; border: 1.5px solid #444; color: #fff; padding: 3px 6px; border-radius: 3px; cursor: ${index === localTracks.length - 1 ? 'default' : 'pointer'}; opacity: ${index === localTracks.length - 1 ? 0.3 : 1}; font-size: 10px;">
                        <i class="fa-solid fa-arrow-down"></i>
                    </button>
                    <!-- Play Button -->
                    <button class="btn-playlist-play" data-index="${index}" style="background: #008080; border: none; color: #fff; padding: 3px 6px; border-radius: 3px; cursor: pointer; font-size: 10px;">
                        <i class="fa-solid fa-play"></i>
                    </button>
                    <!-- Delete Button -->
                    <button class="btn-playlist-delete" data-index="${index}" style="background: #ff3366; border: none; color: #fff; padding: 3px 6px; border-radius: 3px; cursor: pointer; font-size: 10px;">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            `;

            listContainer.appendChild(row);
        });

        // Wire up operations
        listContainer.querySelectorAll('.btn-playlist-up').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.getAttribute('data-index'));
                moveTrack(idx, idx - 1);
            });
        });

        listContainer.querySelectorAll('.btn-playlist-down').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.getAttribute('data-index'));
                moveTrack(idx, idx + 1);
            });
        });

        listContainer.querySelectorAll('.btn-playlist-play').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.getAttribute('data-index'));
                if (window.musicPlayer) {
                    window.musicPlayer.playTrack(idx, true);
                } else {
                    currentTrackIndex = idx;
                }
                renderSettingsPlaylist();
            });
        });

        listContainer.querySelectorAll('.btn-playlist-delete').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.getAttribute('data-index'));
                deleteTrack(idx);
            });
        });
    }

    function moveTrack(from, to) {
        if (to < 0 || to >= localTracks.length) return;
        const temp = localTracks[from];
        localTracks[from] = localTracks[to];
        localTracks[to] = temp;

        if (currentTrackIndex === from) {
            currentTrackIndex = to;
        } else if (currentTrackIndex === to) {
            currentTrackIndex = from;
        }

        if (window.musicPlayer) {
            window.musicPlayer.setCurrentIndex(currentTrackIndex);
            window.musicPlayer.setTracks(localTracks);
        }
        renderSettingsPlaylist();
        playBleepSound(400);
    }

    function deleteTrack(idx) {
        const track = localTracks[idx];
        if (!track) return;

        // 1. Delete from IndexedDB if it was stored locally
        if (track.path.startsWith('indexeddb:')) {
            const dbName = track.path.substring('indexeddb:'.length);
            deleteTrackFromIndexedDB(dbName).catch(err => console.error("Error deleting from IndexedDB:", err));
        }

        // 2. Sync deletion to GitHub if configured
        const config = getGitHubSyncConfig();
        if (config) {
            deleteTrackFromGitHub(track.path);
        }

        if (window.musicPlayer) {
            if (currentTrackIndex === idx) {
                window.musicPlayer.stop();
                currentTrackIndex = 0;
            } else if (currentTrackIndex > idx) {
                currentTrackIndex--;
            }
            window.musicPlayer.setCurrentIndex(currentTrackIndex);
        } else {
            if (currentTrackIndex === idx) {
                currentTrackIndex = 0;
            } else if (currentTrackIndex > idx) {
                currentTrackIndex--;
            }
        }

        localTracks.splice(idx, 1);

        if (window.musicPlayer) {
            window.musicPlayer.setTracks(localTracks);
            if (localTracks.length > 0) {
                window.musicPlayer.playTrack(currentTrackIndex, false);
            } else {
                const trackLabel = document.getElementById('music-box-track-title');
                if (trackLabel) {
                    trackLabel.textContent = "PLAYLIST EMPTY";
                }
            }
        } else {
            const trackLabel = document.getElementById('music-box-track-title');
            if (trackLabel) {
                if (localTracks.length > 0) {
                    trackLabel.textContent = "TRACK: " + localTracks[currentTrackIndex].name;
                } else {
                    trackLabel.textContent = "PLAYLIST EMPTY";
                }
            }
        }

        renderSettingsPlaylist();
        playBleepSound(280);
    }

    // Song Upload Listener
    const songUploader = document.getElementById('upload-playlist-song');
    if (songUploader) {
        songUploader.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            playBleepSound(520);
            
            const songName = file.name.replace(/\.[^/.]+$/, ""); // Strip file extension
            const statusEl = document.getElementById('settings-sync-status');
            const showStatus = (msg, error = false) => {
                if (statusEl) {
                    statusEl.textContent = msg;
                    statusEl.style.color = error ? '#ff0055' : '#00f3ff';
                }
            };
            
            showStatus("Saving locally...");
            try {
                await saveTrackToIndexedDB(file.name, file);
            } catch (err) {
                console.error("Local IndexedDB save failed:", err);
                showStatus("Local Save Failed", true);
            }
            
            const localPath = `indexeddb:${file.name}`;
            
            // Avoid duplicate paths
            const exists = localTracks.some(t => t.path === localPath);
            if (!exists) {
                localTracks.push({ name: songName, path: localPath });
            }
            
            renderSettingsPlaylist();
            
            // If track index was previously empty, update UI
            const trackLabel = document.getElementById('music-box-track-title');
            if (trackLabel && localTracks.length === 1) {
                trackLabel.textContent = "TRACK: " + localTracks[0].name;
                if (window.musicPlayer) {
                    window.musicPlayer.playTrack(0, false);
                }
            }
            
            // 2. Trigger GitHub Sync if configured
            const config = getGitHubSyncConfig();
            if (config) {
                showStatus("Syncing to GitHub...");
                pushTrackToGitHub(file, songName).then((githubPath) => {
                    if (githubPath) {
                        // GitHub sync succeeded! Upgrade the path in localTracks
                        const trackIdx = localTracks.findIndex(t => t.path === localPath);
                        if (trackIdx !== -1) {
                            localTracks[trackIdx].path = githubPath;
                            if (window.musicPlayer) {
                                window.musicPlayer.setTracks(localTracks);
                            }
                            renderSettingsPlaylist();
                        }
                    }
                });
            } else {
                showStatus("Saved locally (offline)");
                setTimeout(() => { showStatus(""); }, 3000);
            }
            
            songUploader.value = '';
        });
    }

    // 3. Image Upload for CAM 04 (Polaroids)
    const imageUpload = document.getElementById('upload-polaroid-image');
    const imageName = document.getElementById('uploaded-image-name');
    const captionInput = document.getElementById('input-polaroid-caption');
    const addPhotoBtn = document.getElementById('btn-add-polaroid');
    
    if (imageUpload && imageName && captionInput && addPhotoBtn) {
        let uploadedImgDataUrl = null;
        
        imageUpload.addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (file) {
                playBleepSound(520);
                imageName.textContent = file.name;
                
                const reader = new FileReader();
                reader.onload = function(evt) {
                    uploadedImgDataUrl = evt.target.result;
                };
                reader.readAsDataURL(file);
            }
        });
        
        addPhotoBtn.addEventListener('click', () => {
            if (!uploadedImgDataUrl) {
                playBleepSound(220); // buzz
                alert("Please choose a photo first!");
                return;
            }
            
            playBleepSound(660);
            const caption = captionInput.value.trim() || "A beautiful memory... 💖";
            
            if (window.addCustomPolaroid) {
                window.addCustomPolaroid(uploadedImgDataUrl, caption);
            }
            
            // Reset image picker
            imageUpload.value = '';
            imageName.textContent = 'No file chosen';
            captionInput.value = '';
            uploadedImgDataUrl = null;
            
            // Navigate to CAM 04 automatically!
            if (window.switchCameraView) {
                window.switchCameraView('cam-04');
            }
            
            // Close modal
            modal.classList.add('hidden');
        });
    }

    // 4. GitHub Sync configuration controls
    loadGitHubSyncSettings();
    const btnSaveSync = document.getElementById('btn-save-github-sync');
    if (btnSaveSync) {
        btnSaveSync.addEventListener('click', saveGitHubSyncSettings);
    }
}

/* ==========================================================================
   16. Camera Map Toggle HUD
   ========================================================================== */
function initMapToggle() {
    const toggleBtn = document.getElementById('btn-toggle-map');
    const mapContainer = document.querySelector('.map-container');
    
    if (toggleBtn && mapContainer) {
        toggleBtn.addEventListener('click', () => {
            playBleepSound(400); // UI feedback beep
            const isHidden = mapContainer.classList.toggle('hidden');
            
            // Toggle chevron text based on visibility state
            const chevrons = toggleBtn.querySelectorAll('.chevron-arrow');
            chevrons.forEach(chevron => {
                chevron.textContent = isHidden ? '^' : 'v';
            });
        });
    }
}

// Balloon popping interactive mechanics
window.popBalloon = function(balloonEl, stringId) {
    if (balloonEl.classList.contains('popped')) return;
    balloonEl.classList.add('popped');
    
    // Hide the string line
    const stringEl = document.getElementById(stringId);
    if (stringEl) {
        stringEl.style.opacity = '0';
    }
    
    // Play Web Audio pop sound
    playProceduralPopSound();
    
    // Create floating popups and particles
    createLovePopup(balloonEl);
};

function playProceduralPopSound() {
    try {
        initAudio();
        if (!audioCtx) return;
        
        // 1. Generate White Noise for the tear/burst sound
        const bufferSize = audioCtx.sampleRate * 0.15; // 0.15 seconds
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        const noiseNode = audioCtx.createBufferSource();
        noiseNode.buffer = buffer;
        
        const noiseFilter = audioCtx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.setValueAtTime(1000, audioCtx.currentTime);
        noiseFilter.Q.setValueAtTime(1.5, audioCtx.currentTime);
        
        const noiseGain = audioCtx.createGain();
        noiseGain.gain.setValueAtTime(0.4, audioCtx.currentTime);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
        
        noiseNode.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(audioCtx.destination);
        
        // 2. Low-frequency Bass Thump for pressure wave
        const thumpOsc = audioCtx.createOscillator();
        const thumpGain = audioCtx.createGain();
        
        thumpOsc.type = 'triangle';
        thumpOsc.frequency.setValueAtTime(150, audioCtx.currentTime);
        thumpOsc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 0.1);
        
        thumpGain.gain.setValueAtTime(0.8, audioCtx.currentTime);
        thumpGain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
        
        thumpOsc.connect(thumpGain);
        thumpGain.connect(audioCtx.destination);
        
        // Start both nodes
        noiseNode.start();
        thumpOsc.start();
        
        noiseNode.stop(audioCtx.currentTime + 0.15);
        thumpOsc.stop(audioCtx.currentTime + 0.15);
    } catch(e) {
        console.log("AudioContext blocked or failed", e);
    }
}

function createLovePopup(balloonEl) {
    const rect = balloonEl.getBoundingClientRect();
    const viewportContent = document.querySelector('.feed-viewport-content');
    if (!viewportContent) return;
    const viewportRect = viewportContent.getBoundingClientRect();
    
    const x = rect.left - viewportRect.left + rect.width / 2;
    const y = rect.top - viewportRect.top + rect.height / 2;
    
    // Floating text element
    const popup = document.createElement('div');
    popup.className = 'love-popup';
    popup.innerText = 'I Love You Powder';
    popup.style.left = `${x}px`;
    popup.style.top = `${y}px`;
    
    viewportContent.appendChild(popup);
    
    // Generate heart explosion particles
    for (let i = 0; i < 8; i++) {
        createHeartParticle(x, y);
    }
    
    // Disappear balloon
    setTimeout(() => {
        balloonEl.style.display = 'none';
    }, 150);
    
    // Disappear text popup
    setTimeout(() => {
        popup.remove();
    }, 1800);
}

function createHeartParticle(x, y) {
    const viewportContent = document.querySelector('.feed-viewport-content');
    if (!viewportContent) return;
    
    const p = document.createElement('div');
    p.className = 'heart-particle';
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    
    const angle = Math.random() * Math.PI * 2;
    const velocity = 25 + Math.random() * 45;
    const tx = Math.cos(angle) * velocity;
    const ty = Math.sin(angle) * velocity - 25; // float slightly upward
    
    p.style.setProperty('--tx', `${tx}px`);
    p.style.setProperty('--ty', `${ty}px`);
    
    viewportContent.appendChild(p);
    
    setTimeout(() => {
        p.remove();
    }, 900);
}

function initStageLightsControl() {
    const toggleLightsBtn = document.getElementById('btn-toggle-lights');
    const lightsLed = document.getElementById('lights-status-led');
    const stageWrapper = document.querySelector('.springtrap-cake-wrapper');
    
    if (toggleLightsBtn && stageWrapper && lightsLed) {
        toggleLightsBtn.addEventListener('click', () => {
            const isActive = toggleLightsBtn.classList.contains('active');
            
            // If battery is dead, prevent turning lights ON
            if (!isActive && flashlightBattery <= 0) {
                return;
            }
            
            playSwitchClickSound();
            
            if (!isActive) {
                // Turn lights ON with realistic flicker
                toggleLightsBtn.classList.add('active');
                lightsLed.className = 'switch-led green';
                stageWrapper.classList.remove('lights-off');
                stageWrapper.classList.add('lights-on-flicker');
                
                playFlickerBuzzSound();
                
                setTimeout(() => {
                    stageWrapper.classList.remove('lights-on-flicker');
                }, 800);
            } else {
                // Turn lights OFF
                toggleLightsBtn.classList.remove('active');
                lightsLed.className = 'switch-led red';
                stageWrapper.classList.add('lights-off');
            }
        });
    }
}

function untieCurtains() {
    const stageCurtains = document.querySelector('.stage-curtains');
    
    if (stageCurtains && !stageCurtains.classList.contains('open')) {
        stageCurtains.classList.add('open');
        playPulleySwooshSound();
    }
}
window.untieCurtains = untieCurtains;

function playSwitchClickSound() {
    try {
        initAudio();
        if (!audioCtx) return;
        
        const clickOsc = audioCtx.createOscillator();
        const thudOsc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        clickOsc.type = 'triangle';
        clickOsc.frequency.setValueAtTime(900, audioCtx.currentTime);
        clickOsc.frequency.exponentialRampToValueAtTime(300, audioCtx.currentTime + 0.02);
        
        thudOsc.type = 'sine';
        thudOsc.frequency.setValueAtTime(80, audioCtx.currentTime);
        thudOsc.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 0.06);
        
        gain.gain.setValueAtTime(0.45, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.06);
        
        clickOsc.connect(gain);
        thudOsc.connect(gain);
        gain.connect(audioCtx.destination);
        
        clickOsc.start();
        thudOsc.start();
        clickOsc.stop(audioCtx.currentTime + 0.06);
        thudOsc.stop(audioCtx.currentTime + 0.06);
    } catch(e) {
        console.log("Switch sound failed", e);
    }
}

function playPulleySwooshSound() {
    try {
        initAudio();
        if (!audioCtx) return;
        
        const duration = 1.6;
        const sampleRate = audioCtx.sampleRate;
        const bufferSize = sampleRate * duration;
        const buffer = audioCtx.createBuffer(1, bufferSize, sampleRate);
        const data = buffer.getChannelData(0);
        
        // Generate a textured noise buffer with high-frequency ring jingle oscillations
        for (let i = 0; i < bufferSize; i++) {
            const t = i / sampleRate;
            let noise = Math.random() * 2 - 1;
            
            // Ring jingles: high-frequency sweep modulated for sliding metallic ring sounds
            const ringJingle = Math.sin(2 * Math.PI * 1800 * t) * Math.sin(2 * Math.PI * 14 * t) * 0.08;
            
            // Add occasional sliding pop crackles representing rings dragging on curtain rod
            let pop = 0;
            if (Math.random() < 0.006) {
                pop = (Math.random() * 2 - 1) * 0.35;
            }
            
            data[i] = noise * 0.6 + ringJingle + pop;
        }
        
        const noiseNode = audioCtx.createBufferSource();
        noiseNode.buffer = buffer;
        
        // 1. Fabric Friction filter: Bandpass that sweeps from 420Hz down to 170Hz (heavy canvas slide)
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(420, audioCtx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(170, audioCtx.currentTime + duration);
        filter.Q.setValueAtTime(1.4, audioCtx.currentTime);
        
        // 2. Highpass filter for metallic rings sliding
        const ringFilter = audioCtx.createBiquadFilter();
        ringFilter.type = 'highpass';
        ringFilter.frequency.value = 1600;
        
        // 3. Low frequency rumble (curtain rod mechanical resonance)
        const rumbleOsc = audioCtx.createOscillator();
        rumbleOsc.type = 'triangle';
        rumbleOsc.frequency.setValueAtTime(60, audioCtx.currentTime);
        rumbleOsc.frequency.linearRampToValueAtTime(40, audioCtx.currentTime + duration);
        
        const rumbleGain = audioCtx.createGain();
        rumbleGain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        rumbleGain.gain.linearRampToValueAtTime(0.05, audioCtx.currentTime + 0.2); // fade in
        rumbleGain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration); // fade out
        
        rumbleOsc.connect(rumbleGain);
        rumbleGain.connect(audioCtx.destination);
        
        // Connect noise node through both filters
        const mainGain = audioCtx.createGain();
        mainGain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        mainGain.gain.linearRampToValueAtTime(0.12, audioCtx.currentTime + 0.25); // fade in swoosh
        mainGain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration); // fade out
        
        noiseNode.connect(filter);
        filter.connect(mainGain);
        
        // Connect noise node also to ring filter with low volume
        const ringGain = audioCtx.createGain();
        ringGain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        ringGain.gain.linearRampToValueAtTime(0.03, audioCtx.currentTime + 0.3);
        ringGain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        
        noiseNode.connect(ringFilter);
        ringFilter.connect(ringGain);
        
        // Connect gains to output
        mainGain.connect(audioCtx.destination);
        ringGain.connect(audioCtx.destination);
        
        // Start nodes
        noiseNode.start();
        rumbleOsc.start();
        
        noiseNode.stop(audioCtx.currentTime + duration);
        rumbleOsc.stop(audioCtx.currentTime + duration);
    } catch(e) {
        console.log("Swoosh sound failed", e);
    }
}

function playFlickerBuzzSound() {
    try {
        initAudio();
        if (!audioCtx) return;
        
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(60, audioCtx.currentTime); // 60Hz power line hum
        
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        // Burst 1
        gain.gain.linearRampToValueAtTime(0.2, audioCtx.currentTime + 0.05);
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime + 0.15);
        // Burst 2
        gain.gain.linearRampToValueAtTime(0.25, audioCtx.currentTime + 0.25);
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime + 0.38);
        // Burst 3
        gain.gain.linearRampToValueAtTime(0.3, audioCtx.currentTime + 0.5);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.75);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + 0.8);
    } catch(e) {
        console.log("Flicker sound failed", e);
    }
}

function initCanvasNoise() {
    const canvas = document.getElementById('static-screen');
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    let animationFrameId = null;
    
    function resize() {
        canvas.width = Math.ceil((canvas.offsetWidth || window.innerWidth) / 3);
        canvas.height = Math.ceil((canvas.offsetHeight || window.innerHeight) / 3);
    }
    
    window.addEventListener('resize', resize);
    resize();
    
    function renderNoise() {
        if (!canvas.classList.contains('active')) {
            animationFrameId = null;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }
        
        const w = canvas.width;
        const h = canvas.height;
        const imgData = ctx.createImageData(w, h);
        const data = imgData.data;
        const len = data.length;
        
        for (let i = 0; i < len; i += 4) {
            const noiseVal = Math.random() < 0.5 ? 0 : 255;
            data[i] = noiseVal;     // R
            data[i+1] = noiseVal;   // G
            data[i+2] = noiseVal;   // B
            data[i+3] = 230;        // A (high opacity for solid static feel)
        }
        
        ctx.putImageData(imgData, 0, 0);
        animationFrameId = requestAnimationFrame(renderNoise);
    }
    
    const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.attributeName === 'class') {
                const isActive = canvas.classList.contains('active');
                if (isActive && !animationFrameId) {
                    renderNoise();
                }
            }
        });
    });
    
    observer.observe(canvas, { attributes: true });
}

/* ==========================================================================
   21. Interactive Timeline Path Hover Card
   ========================================================================== */
function initTimelineInteractive() {
    const nodeGroups = document.querySelectorAll('.timeline-node-group');
    const detailCard = document.getElementById('timeline-detail-card');
    
    if (!detailCard || nodeGroups.length === 0) return;
    
    nodeGroups.forEach(group => {
        group.addEventListener('mouseenter', () => {
            const year = group.getAttribute('data-year');
            const desc = group.getAttribute('data-desc');
            const status = group.getAttribute('data-status');
            const color = group.getAttribute('data-color');
            
            // Build neon box popup content
            detailCard.innerHTML = `
                <div class="crt-card-inner" style="border-color: ${color}; box-shadow: 0 0 25px ${color}bf;">
                    <div class="crt-card-header" style="color: ${color}; text-shadow: 0 0 5px ${color}80;">${year}</div>
                    <div class="crt-card-body">${desc}</div>
                    <div class="crt-card-footer" style="color: ${color};">${status}</div>
                </div>
            `;
            detailCard.style.display = 'flex';
            
            // Play subtle UI focus click sound
            playBleepSound(420);
        });
        
        group.addEventListener('mouseleave', () => {
            detailCard.style.display = 'none';
        });
    });
}

/* ==========================================================================
   22. Interactive Retro Computer Terminal (CAM 06)
   ========================================================================== */
function initRetroComputer() {
    const iconToSofiu = document.getElementById('icon-to-sofiu');
    const iconArcade = document.getElementById('icon-arcade');
    const iconFazerblast = document.getElementById('icon-fazerblast');
    const iconDiagnostics = document.getElementById('icon-diagnostics');
    
    const explorerWin = document.getElementById('retro-explorer-window');
    const explorerTitle = document.getElementById('retro-explorer-title');
    const closeExplorerBtn = document.getElementById('btn-close-retro-explorer');
    const desktopResetBtn = document.getElementById('btn-desktop-reset');
    
    const panelSofiu = document.getElementById('explorer-content-sofiu');
    const panelArcade = document.getElementById('explorer-content-arcade');
    const panelFazerblast = document.getElementById('explorer-content-fazerblast');
    const panelSystem = document.getElementById('explorer-content-system');
    
    const btnReadHeartwarming = document.getElementById('btn-read-heartwarming');
    const inlineMessage = document.getElementById('explorer-inline-message');

    if (!explorerWin) return;

    function hideAllPanels() {
        panelSofiu.classList.add('hidden');
        panelArcade.classList.add('hidden');
        panelFazerblast.classList.add('hidden');
        panelSystem.classList.add('hidden');
        if (inlineMessage) {
            inlineMessage.classList.add('hidden');
        }
    }

    function openWindow(title, activePanel) {
        explorerWin.classList.remove('hidden');
        hideAllPanels();
        activePanel.classList.remove('hidden');
        explorerTitle.textContent = title;
        playBleepSound(440);
    }

    if (iconToSofiu) {
        iconToSofiu.addEventListener('click', () => {
            openWindow('Folder: /to_Sofiu', panelSofiu);
        });
    }

    if (iconArcade) {
        iconArcade.addEventListener('click', () => {
            openWindow('Folder: /arcade_scores', panelArcade);
        });
    }

    if (iconFazerblast) {
        iconFazerblast.addEventListener('click', () => {
            openWindow('Folder: /fazerblast_cfg', panelFazerblast);
        });
    }

    if (iconDiagnostics) {
        iconDiagnostics.addEventListener('click', () => {
            openWindow('Folder: /system_status', panelSystem);
        });
    }

    if (closeExplorerBtn) {
        closeExplorerBtn.addEventListener('click', () => {
            explorerWin.classList.add('hidden');
            playBleepSound(300);
        });
    }

    if (desktopResetBtn) {
        desktopResetBtn.addEventListener('click', () => {
            explorerWin.classList.add('hidden');
            playBleepSound(350);
        });
    }

    if (btnReadHeartwarming && inlineMessage) {
        btnReadHeartwarming.addEventListener('click', () => {
            inlineMessage.classList.toggle('hidden');
            playBleepSound(inlineMessage.classList.contains('hidden') ? 380 : 460);
        });
    }

    const feedCam6 = document.getElementById('feed-cam6');
    window.addEventListener('mousemove', (e) => {
        if (!feedCam6 || isGameOver || isShiftWon) return;
        const rect = feedCam6.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        feedCam6.style.setProperty('--local-mouse-x', `${x}px`);
        feedCam6.style.setProperty('--local-mouse-y', `${y}px`);
    });
}

