---
name: react-bits
description: Use React Bits source components when building or improving Minglos React UI, carousels, backgrounds and interactions, when appropriate to the design and performance budget.
---

# React Bits for Minglos

Official catalog: https://reactbits.dev/
Source: https://github.com/DavidHDev/react-bits

React Bits supplies individual source components, not a universal runtime dependency. Choose the TypeScript/plain CSS implementation where available to match the existing project. Search the existing code for an equivalent first; avoid duplicate carousels or animation systems.

1. Choose a component from the official catalog and read its installation and dependency instructions.
2. Inspect its source and the applicable license before using it. The official registry supports individual component JSON at `https://reactbits.dev/r/<registry-item>.json`; use the exact registry item identifier from the component's official instructions. Prefer importing only the files and dependencies needed by the chosen component.
3. Adapt spacing, colors, fonts, content, responsive layout, keyboard interaction and reduced-motion behavior to Minglos. Do not blindly replace a working component, install an entire catalog, or add a second scroll engine.
4. Verify touch and click behavior, responsive clipping, accessibility, static export compatibility and bundle impact; use the project's existing checks.
5. Keep original source licensing/credits with imported code where required and record the upstream component and source version in the change.

Do not install paid components or services without approval. No new component is added to the live UI merely by enabling this skill.
