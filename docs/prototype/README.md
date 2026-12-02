# DeadBolt design prototype

This folder holds a static design prototype of DeadBolt. It was made by hand, outside Kiro, and it runs entirely in the browser. It has no server, and the chain, sign-in, key servers and messages in it are all simulated.

Use it only as the visual and behavioural reference. It shows how the screens look and how the lifecycle plays out (alive, missed check-ins, grace period, release, claim). It is not the product, and nothing here should be shipped or copied as production code.

The real app lives in `web/`. Kiro builds it from the spec in `.kiro/specs/deadbolt-ui/`, following the design system in `.kiro/steering/design-system.md`.

Live prototype: https://deadbolt-lab.vercel.app

To run it locally, open `index.html` in a browser.
