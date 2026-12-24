import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
const meta = {
  title: "Minglos/Design system/Buttons",
  args: { onClick: fn() },
  render: ({ onClick }: { onClick: () => void }) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
      <button className="btn btn-sun" onClick={onClick}>Request a seat</button>
      <button className="btn btn-white">View details</button>
      <button className="btn btn-pink">Save plan</button>
      <button className="btn btn-ink" disabled>Unavailable</button>
    </div>
  ),
} satisfies Meta<{ onClick: () => void }>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Variants: Story = {};
export const Interactions: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Request a seat" }));
    await expect(args.onClick).toHaveBeenCalledTimes(1);
    await expect(canvas.getByRole("button", { name: "Unavailable" })).toBeDisabled();
  },
};
