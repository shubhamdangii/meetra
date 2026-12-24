---
name: penpot
description: Use an authorized Penpot design file for Minglos wireframes, design systems, component references, design tokens, prototyping, and design-to-code work.
---

# Penpot design workflow

Official project: https://github.com/penpot/penpot
Design workspace: https://design.penpot.app/
Official MCP connection guide: https://help.penpot.app/mcp/

Penpot is a separate design workspace, not a React dependency. Minglos does not require a Penpot server on GitHub Pages or in its production bundle.

## Connect a design workspace (one-time, when needed)

1. Create or open an authorized Penpot workspace and Minglos design file.
2. In Penpot account settings, use Integrations → MCP Server and enable it if available. Use the official client configuration supplied by Penpot in the account UI; configure a trusted compatible MCP client outside the repository.
3. Open the desired design file and connect it through Penpot's MCP toolbar. Start with a read-only inspection to confirm the selected file.
4. If the remote option is unavailable, the official guide describes the optional local server: `npx @penpot/mcp@stable` (Node.js 22 recommended). Review the package/version first, follow the guide to load the local plugin, and connect the intended file. This command is not invoked by any Minglos build or deployment.

Never commit MCP keys, access tokens or credentials. Do not create a hosted instance, paid plan, or authorize external access without permission. If there is no connected file, report that limitation; do not claim that a design has been synchronized.

## Design-to-code

- Inspect authorized design components, tokens, layout, fonts and assets when available. Match the intended design but preserve Minglos' existing functionality.
- Use shared design tokens and reusable React components rather than unreviewed generated markup.
- Confirm mobile and desktop states, accessibility, real content and interactions. Compare screenshots to the design, and request approval before publishing.
- For design-file edits, confirm scope and permissions; never modify unrelated files.
