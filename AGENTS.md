# GitHub operations

Use gh-axi for GitHub operations in this project (repository info, pull requests, issues, Actions and releases). Invoke it with `./tools/gh-axi` from this repository. The wrapper uses the project-local installation and GitHub CLI in `.tools/`; it does not require global packages.

Use ordinary `git` for local Git operations such as status, diffs, branches and commits. gh-axi wraps the GitHub CLI rather than replacing Git.

If authentication is missing, ask the user to complete `.tools/bin/gh auth login --web`. Never put tokens in source files or chat messages.


# Map level placement

- Treat each map's road centreline as the source of truth. Never place level dots independently by eye or at equal Y intervals: bends have different lengths.
- Distribute level centres at equal distances **along the road** using `WinterMapLayout.distribute` in `map-level-layout.js`. Preserve the first/last playable positions and the intended level count. Store road anchors separately from generated level positions.
- After changing a background, retrace its centreline in the image's native aspect ratio, regenerate positions, and visually check every bend at the actual interface scale. All platforms must stay on the road; neighbouring platforms must not overlap; no large gaps are allowed. Keep the first level clear of the Play button.
- Run `node --test tools/map-level-layout.test.js tools/levels.test.js` before handing off a map change. The spacing check must independently measure the generated centres against the road, rather than only checking the configured step.
- Map previews stay local unless the user explicitly requests publishing.
