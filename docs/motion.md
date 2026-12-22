# Motion and replay checks

Channel changes and live updates use the shared helpers in `src/core/motion.js`. Replays stay at the latest result until played. Use the slider to scrub and End to return to the final state. With reduced motion enabled, playback advances manually. The audio visualizer uses a local object URL and releases it when leaving Music Lab.

## NBA lineups

The Lineups tab treats five distinct starters marked in the box score as confirmed. Before tipoff it can use the active roster and up to five earlier games within 45 days. The most recent game has weight five, decreasing by one per game. The tab labels that estimate and its data date. Missing or insufficient evidence leaves the roster visible without a projected five. Averages come from the season snapshot, separate from the selected player's game line.

To add an action photograph, use an image licensed for web display and cropping. Add the original under `assets/lineups/`, register its ESPN player ID, team, attribution and source in `lineupArt`, and give it a dedicated crop in `src/sports/sports.css`. The current credit renderer assumes CC BY 4.0, so adjust it for any other license. Keep each player's team restriction so old uniforms stay out of new team cards. Missing photos fall back to a headshot, then a jersey number or team identity.

- [Victor Wembanyama, San Antonio Spurs, 2025 NBA Cup](https://commons.wikimedia.org/wiki/File:Victor_Wembanyama_San_Antonio_Spurs_2025_NBA_Cup.jpg) by Daiei Onoguchi, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). CSS crops the image for display.
- Circuit outlines are simplified from [Tomislav Bacinger’s F1 circuits](https://github.com/bacinger/f1-circuits), with the [MIT notice](../assets/f1-circuits-license.txt). The trace shows the course shape. Lap positions come from [Jolpica](https://github.com/jolpica/jolpica-f1) on request.

## Before deploying

Run `node --test tests/*.test.js` and `python scripts/build_site.py`. Serve the resulting `_site` directory and check both desktop and phone widths.

1. Switch teams in NBA Lineups, select a starter and expand the bench. Block image requests and confirm names and numbers remain readable.
2. Play and filter a Shot Chart. Replay a scoring run and verify the score, lead and court markers agree. A free throw changes the score without adding a field goal marker.
3. In Bowling, enter a line with a breakpoint and verify the replay ends there. Record a turkey, then leave a pin.
4. Replay the F1 standings and try a finished race with lap timing, both online and with the timing service blocked.
5. Open an audio file in Music Lab, play it and switch channels. Playback must stop. Repeat the replay checks with reduced motion.
