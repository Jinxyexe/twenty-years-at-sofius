# 🐻 Twenty Years at Sofiu's | Happy 20th Birthday! 🐻

A highly immersive, interactive, and beautifully designed birthday dashboard themed around the **Five Nights at Freddy's 2 Title Screen & Security Monitor**, custom-built to celebrate Sofiu's landmark 20th birthday anniversary.

---

## 🌟 Interactive Features

1. **FNAF 2 Splash Title Screen**:
   - Classic stacked glitch logo title: **"TWENTY YEARS AT SOFIU'S"**.
   - Blinking Red recording indicator (`● REC`) and status flags (`NIGHT 20 | 12:00 AM`).
   - Dynamic flashlight mouse-tracking sweep that casts a spot beam across the dark screen, revealing animatronic silhouettes.
   - Glitching toy animatronics characters (Toy Bonnie, Toy Chica, Toy Freddy, Mangle) that react dynamically.
   - Interactive menu triggers to access the shift or run system diagnostics.

2. **Special Access (Sandbox Mode)**:
   - Launch the dashboard via the **SPECIAL ACCESS** title menu button to explore the interface without constraints.
   - Locks flashlight battery and music box winder levels at 100% (bypassing depletion).
   - Deactivates jumpscares entirely.
   - Slows down the shift time clock to 5 minutes per hour (30 minutes total shift survival time) so you can explore folders, play songs, and inspect milestones without feeling rushed.

3. **Security Camera Monitor Viewport**:
   - Toggle through cameras to review birthday content, accompanied by a visual CRT static grain flash and static noise sweep:
     - **CAM 01: Party Room** - Virtual Birthday Cake (light/extinguish candles to trigger fanfares).
     - **CAM 02: Prize Corner** - 20 Wishes for your 20s (click glowing prize coins to flip and retrieve blessings).
     - **CAM 03: Supply Closet** - Jar of Sweet Thoughts (tap the jar to shake and pull random compliments).
     - **CAM 04: Parts & Service** - Winding chronological road path representing milestone logs (Born on July 4th 2006 to today) and future paramedic training destinations. Hovering cards displays detailed milestones in high shadow glow.
     - **CAM 05: Show Stage** - Audio winder player. Animatronics (Toy Bonnie, Chica, Freddy, Mangle) and a desktop plushie sing reactively with physical mechanical jaw and head movements driven by the sound frequencies.
     - **CAM 06: Safe Room** - Wood-case CRT computer terminal cabinet representing a functional desktop OS. Open folders (arcade scores, corrupted alert configs, CPU levels) or read Tejas's heartwarming birthday wishes files inline.

4. **Prize Corner Music Box Winder**:
   - Matches the Puppet's music box mechanic from FNAF 2. Hold down the winding button to recharge it, playing mechanical ticking sound effects.

5. **Audio Synthesis & CDNs**:
   - Synthesizes eerie ambient ventilation hums, switcher clicks, and screeching alarms dynamically using Web Audio API context.
   - Loads secure HTTPS CDN scripts for canvas confetti showers and font icons.

---

## 🛠️ Technology Stack
- **HTML5**: Structured templates and responsive viewports.
- **CSS3 (Vanilla)**: CRT scanlines, screen refreshes, wood shaders, card flips, and glitched keyframes.
- **JavaScript (Vanilla)**: Sound synthesizers, coordinate trackers, clock cycles, winder intervals, and folder drawers.

---

## 🚀 How to Deploy on GitHub Pages

You can easily publish this project online to share it with Sofiu and others:

### Step 1: Create a GitHub Repository
1. Log in to your account at [GitHub](https://github.com/).
2. Click **New** to create a new repository.
3. Name it (e.g., `twenty-years-at-sofius`) and set it to **Public**.
4. Click **Create repository** (do not add a README, license, or gitignore as they are already included here!).

### Step 2: Push the Files to GitHub
Run the following commands inside your local `Powder` folder in your terminal:
```bash
git init
git add .
git commit -m "Initialize Twenty Years at Sofiu's Birthday Dashboard"
git branch -M main
git remote add origin https://github.com/<your-username>/twenty-years-at-sofius.git
git push -u origin main
```
*(Replace `<your-username>` with your actual GitHub username).*

### Step 3: Turn on GitHub Pages
1. Go to your repository page on GitHub.
2. Click the **Settings** tab at the top right of the page.
3. In the left-hand column under the "Code and automation" section, click **Pages**.
4. Under "Build and deployment" -> "Source", select **Deploy from a branch**.
5. Under "Branch", select **main** (or your current branch) and folder **/ (root)**, then click **Save**.

Wait about 1–2 minutes. Refresh the page, and GitHub will provide a public link (e.g., `https://<your-username>.github.io/twenty-years-at-sofius/`) where the dashboard is live and fully interactive!
