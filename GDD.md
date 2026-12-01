# RailSim India — Game Design Document (v0.1)

## Core Concept
A first-person cab-view Indian Railways driving simulator focused on authentic locomotive handling, braking physics, and 4-aspect signaling.

## Vertical Slice Scope
- **Locomotive:** Indian Railways WAP-7 (3-phase AC electric, max speed 130 km/h, 16-notch throttle, regenerative + air braking).
- **Route:** Scaled 12 km electrified double-line stretch:
  1. KSR Bengaluru (SBC) — 0.0 km (Start)
  2. Kengeri (KGI) — 5.5 km (Scheduled Stop, 20s dwell)
  3. Ramanagaram (RMGM) — 12.0 km (Terminus)
- **Camera:** Fixed Cab View (default) + External Chase Cam toggle (`C`).

## Core Gameplay Mechanics
- **Controls:**
  - `W` / `S`: Throttle Notch Up / Down (0 to 16)
  - `A` / `D`: Air Brake Apply / Release (0% to 100%)
  - `E`: Emergency Brake
  - `Space`: Horn (dual-tone)
  - `H`: Headlight toggle
  - `O`: Open/Close Passenger Doors (only when stopped at a platform)
- **4-Aspect Indian Railways Signaling:**
  - **Green:** Proceed at sectional max speed.
  - **Double Yellow (Attention):** Prepare to pass next signal at 60 km/h.
  - **Yellow (Caution):** Prepare to stop at the next signal (limit 30 km/h).
  - **Red (Danger):** Stop before signal. Passing triggers an immediate SPAD (Signal Passed at Danger) emergency brake and run failure.
- **Scoring:** Start at 1000 points. Deduct points for overspeeding, harsh braking (>1.2 m/s²), missing platform stopping markers, or late arrival.