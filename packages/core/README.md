# Figma to Code SDK

```js
import { convert, inspect, targets } from "@figma-to-code/core";
const { layers, tokens } = inspect(selection);
const { code, files, diagnostics } = await convert(selection, {
  target: "react-tailwind",
});
```

Pass a parsed REST frame, an array of selected nodes or a Figma file nodes response. No Figma host or account is required. Review image placeholders and diagnostics before integrating code.

[Guide](https://github.com/bernaferrari/FigmaToCode/blob/main/apps/web/public/agents/guide.md)
