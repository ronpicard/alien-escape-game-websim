# Alien Escape

Fly a saucer from the city streets, through the clouds and past the planets, to a black hole 25 km up.

**[Play it in your browser](https://ronpicard.github.io/alien-escape-game-websim/)** on a computer or a phone.

## How to play

|       | Keyboard and mouse       | Touch          |
| ----- | ------------------------ | -------------- |
| Steer | WASD, arrow keys or drag | Drag anywhere  |
| Fire  | Space                    | Hold **Fire**  |
| Boost | Shift                    | Hold **Boost** |
| Pause | P or Escape              | Pause button   |
| Mute  | M                        | Speaker button |

- **Follow the coins.** They mark a line that is always clear of obstacles.
- **Regular** mode gives you three shields. Every 30 coins repairs one, and you are safe for two seconds after a hit.
- **Invincible** mode lets nothing stop you.
- Pick Slow, Medium or Fast, or set your own top speed and acceleration. Boost triples the top speed.

The climb passes through eight zones: Ground Level, Lower Atmosphere (2 km), Upper Atmosphere (5 km), Low Orbit (8 km), Near Space (12 km), Mid Space (16 km), Deep Space (20 km) and Approaching Singularity (23 km).

## How it works

The game is plain JavaScript modules with no build step, so GitHub Pages serves this folder as it is.

- `src/sim.js` holds all the rules: flight, obstacles, coins, shots and hits. It never touches the page, so the tests can fly thousands of metres in a moment.
- `src/view/` draws it with [three.js](https://threejs.org/). The sky, clouds, city, planets and black hole are all drawn by code, with no image files. Detail drops by itself on slower devices.
- `src/config.js` has the zones, speeds and obstacle mix.

### Working on it

You need Node 22 or newer.

```sh
npm ci
npm start              # serve the game at the address it prints
npm run check          # lint, types and rule tests
npx playwright install chromium
npm run test:e2e       # play it in a real browser
npm run vendor         # copy three.js and the font again after an update
```

Add `?at=12000` to the address to start higher up, `?pilot=1` to watch it fly itself, or `?seed=5` to repeat a flight.

## History

- **2025:** the first version, built in WebSim with Gemini 2.5 Pro, ChatGPT 4.1, Claude Sonnet 3.7 and DeepSeek V3.1. Its story is below, and its code is at [`ba70ac2`](https://github.com/ronpicard/alien-escape-game-websim/tree/ba70ac28f515dc0797b17474a5610674975f70cc).
- **December 2026:** rebuilt with Claude Opus 5.6. The zones, music, speeds and modes stayed. The graphics, ship, obstacles, controls and rules code are new.

## How the first version was made

**WebSim** is a platform that lets you create fully functional web games using **natural language prompts** instead of traditional coding. It leverages modern large language models (LLMs) to translate your creative ideas into playable HTML/CSS/JavaScript games, exposing editable game variables for further tuning.

For the first version, I explored multiple LLMs including:

- Gemini 2.5 Pro
- ChatGPT 4.1
- Sonnet 3.7
- DeepSeek V3.1

## Project Overview: _Alien Escape_

**Alien Escape** is a vertical-scrolling game where you pilot an alien spaceship on a journey toward a black hole. The environment evolves as you ascend—from grassy landscapes to deep space—dodging obstacles like satellites, ships, and planets.

### Key features of the first version

- Smooth transitions between environment layers (Earth to space)
- Interactive hazards and obstacles
- Supports both desktop and mobile
- Configurable gameplay parameters (speed, spawn rates, etc.)
- Sound effects and UI buttons

### Development highlights

- Built using prompt programming via WebSim
- Initial prototype completed in ~3 hours
- Total development time: 20+ hours (mostly waiting on model regeneration)
- Hybrid workflow: prompt-driven code generation + manual debugging

## Lessons Learned

### Limitations of Prompt-Based Development

- **Context Limits**: LLMs struggle with large projects beyond ~3,000 LOC due to token constraints.
- **Workarounds**: Switched models, rewrote prompts, or manually revised code when logic broke down.
- **Best Practices**: Keep complexity low or modularize features to stay within token windows.

## The Future of Prompt Programming

WebSim hints at a future where **natural language becomes the primary interface for creation**—not just in games, but in broader software, world-building, and even physical construction via robotics and AI.

### Key Insights:

- Creative fluency may soon outweigh technical fluency
- Hybrid workflows (AI + human reasoning) are essential today
- Tomorrow's creators will shape reality by imagining it, not coding it line-by-line

## Final Thoughts

**Alien Escape** was a window into the evolving landscape of AI-assisted creation. The combination of prompt programming and LLMs like ChatGPT unlocks a new kind of workflow—faster, more intuitive, and deeply creative.

---

_Built with curiosity, creativity, and code written mostly by machines._

## Licences

The game is under the [MIT licence](LICENSE). It includes [three.js](vendor/three/LICENSE) (MIT) and the [Oxanium](fonts/LICENSE) typeface (SIL Open Font License).
