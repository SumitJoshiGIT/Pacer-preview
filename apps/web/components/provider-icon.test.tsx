import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { GithubIcon, GoogleIcon, ProviderIcon } from "./provider-icon";

describe("ProviderIcon", () => {
  it("renders a GoogleIcon svg for provider=google", () => {
    const { container } = render(<ProviderIcon provider="google" />);
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("renders a GithubIcon svg for provider=github", () => {
    const { container } = render(<ProviderIcon provider="github" />);
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("renders nothing for an unknown provider", () => {
    const { container } = render(<ProviderIcon provider="twitter" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("forwards a custom className to the underlying icons", () => {
    const { container: gh } = render(<GithubIcon className="custom-class" />);
    expect(gh.querySelector("svg.custom-class")).not.toBeNull();

    const { container: gg } = render(<GoogleIcon className="custom-class" />);
    expect(gg.querySelector("svg.custom-class")).not.toBeNull();
  });
});
