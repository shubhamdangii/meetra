import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import FirstMeetupFaq from "../components/FirstMeetupFaq";
const meta = { title: "Minglos/First meetup FAQ", component: FirstMeetupFaq } satisfies Meta<typeof FirstMeetupFaq>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const ExpandAndCollapse: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const question = canvas.getByText("What should I say when I arrive?");
    await userEvent.click(question);
    await expect(question.closest("details")).toHaveAttribute("open");
    await userEvent.click(question);
    await expect(question.closest("details")).not.toHaveAttribute("open");
  },
};
