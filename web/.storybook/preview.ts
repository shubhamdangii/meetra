import type { Preview } from "@storybook/nextjs-vite";
import "../src/app/globals.css";
const preview: Preview = {
  parameters: {
    layout: "padded",
    viewport: {
      options: {
        smallPhone: { name: "Small phone", styles: { width: "360px", height: "800px" }, type: "mobile" },
        phone: { name: "Phone", styles: { width: "390px", height: "844px" }, type: "mobile" },
        tablet: { name: "Tablet", styles: { width: "768px", height: "1024px" }, type: "tablet" },
        landscape: { name: "Tablet landscape", styles: { width: "1024px", height: "768px" }, type: "tablet" },
        laptop: { name: "Laptop", styles: { width: "1440px", height: "960px" }, type: "desktop" },
      },
    },
  },
};
export default preview;
