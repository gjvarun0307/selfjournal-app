import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import { SUPPORT_URL, SupportLink } from "./support-link";

afterEach(() => jest.restoreAllMocks());

describe("SupportLink", () => {
  it("hands the helpline search to the browser on tap, and only then", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await render(<SupportLink />);
    expect(open).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText("Need support?"));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("https://www.google.com/search?q=support+helpline+near+me");
    expect(SUPPORT_URL).toBe("https://www.google.com/search?q=support+helpline+near+me");
  });

  it("is a link for screen readers", async () => {
    await render(<SupportLink />);
    expect(screen.getByRole("link", { name: "Need support?" })).toBeTruthy();
  });
});
