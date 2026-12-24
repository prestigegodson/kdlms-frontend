import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "@/api/auth";
import { ApiError } from "@/api/client";
import * as publicTutorsApi from "@/api/publicTutors";
import type { PublicTutorProfile } from "@/api/publicTutors";
import { PublicTutorPage } from "@/features/creators/public/PublicTutorPage";

vi.mock("@/api/auth", async () => {
  const actual = await vi.importActual<typeof import("@/api/auth")>("@/api/auth");
  return { ...actual, getAuthConfig: vi.fn() };
});
vi.mock("@/api/publicTutors", async () => {
  const actual = await vi.importActual<typeof import("@/api/publicTutors")>("@/api/publicTutors");
  return { ...actual, getPublicTutor: vi.fn(), submitJoinRequest: vi.fn() };
});

const PROFILE: PublicTutorProfile = {
  handle: "ada-maths",
  businessName: "Ada's Maths",
  tutorName: "Ada Lovelace",
  bio: "WAEC and JAMB prep.\nSmall groups.",
  logoVersion: "abc123",
  bannerVersion: null,
  photoVersion: null,
  links: [
    { platform: "WHATSAPP", value: "+234 803 000 0000" },
    { platform: "INSTAGRAM", value: "https://instagram.com/ada" },
  ],
  joinRequestsEnabled: true,
  timezone: "Africa/Lagos",
  teaching: {
    subjects: [],
    exams: [],
    availability: [],
    inPerson: false,
    country: null,
    region: null,
    city: null,
  },
};

function renderPage(path = "/tutors/ada-maths") {
  const router = createMemoryRouter([{ path: "/tutors/:handle", element: <PublicTutorPage /> }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
}

describe("PublicTutorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authApi.getAuthConfig).mockResolvedValue({ googleClientId: null, captchaSiteKey: null });
  });

  it("shows the tutor's public details and contact links", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue(PROFILE);
    renderPage();

    expect(await screen.findByRole("heading", { name: "Ada's Maths" })).toBeInTheDocument();
    expect(publicTutorsApi.getPublicTutor).toHaveBeenCalledWith("ada-maths");
    expect(screen.getByText("with Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText(/WAEC and JAMB prep/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Ada's Maths logo" })).toHaveAttribute(
      "src",
      expect.stringContaining("/api/v1/public/tutors/ada-maths/logo?v=abc123"),
    );
    const whatsapp = screen.getByRole("link", { name: /WhatsApp/ });
    expect(whatsapp).toHaveAttribute("href", "https://wa.me/2348030000000");
    expect(whatsapp).toHaveAttribute("rel", "nofollow noopener noreferrer");
    expect(screen.getByRole("link", { name: /Instagram/ })).toHaveAttribute("href", "https://instagram.com/ada");
  });

  it("shows the tutor's picture before About", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue({ ...PROFILE, photoVersion: "p1" });
    renderPage();

    const photo = await screen.findByRole("img", { name: "Ada Lovelace" });
    expect(photo).toHaveAttribute("src", expect.stringContaining("/api/v1/public/tutors/ada-maths/photo?v=p1"));
    const about = screen.getByRole("heading", { name: "About" });
    expect(photo.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no picture when the tutor hasn't added one", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue(PROFILE);
    renderPage();

    await screen.findByRole("heading", { name: "About" });
    expect(screen.queryByRole("img", { name: "Ada Lovelace" })).not.toBeInTheDocument();
  });

  it("shows the picture without a bio", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue({
      ...PROFILE,
      photoVersion: "p1",
      bio: null,
      links: [],
      joinRequestsEnabled: false,
    });
    renderPage();

    expect(await screen.findByRole("img", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "About" })).not.toBeInTheDocument();
    expect(screen.queryByText(/hasn't added any details/)).not.toBeInTheDocument();
  });

  it("shows what, when and where the tutor teaches", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue({
      ...PROFILE,
      teaching: {
        subjects: [{ name: "English", levels: ["PRIMARY", "ADULT"] }],
        exams: [{ name: "JAMB", subjects: ["Physics"] }],
        availability: [
          { dayOfWeek: 1, startMinute: 540, endMinute: 720 },
          { dayOfWeek: 1, startMinute: 960, endMinute: 1080 },
        ],
        inPerson: true,
        country: "NG",
        region: "Lagos",
        city: "Ikeja",
      },
    });
    renderPage();

    expect(await screen.findByText("Primary, Adult")).toBeInTheDocument();
    expect(screen.getByText("JAMB")).toBeInTheDocument();
    expect(screen.getByText("Physics")).toBeInTheDocument();
    expect(screen.getByText("09:00–12:00, 16:00–18:00")).toBeInTheDocument();
    expect(screen.getByText(/tutor's timezone, Africa\/Lagos/)).toBeInTheDocument();
    expect(screen.getByText("Ikeja, Lagos, Nigeria")).toBeInTheDocument();
  });

  it("leaves out teaching sections the tutor hasn't filled in, and links to the directory", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue(PROFILE);
    renderPage();

    expect(await screen.findByRole("link", { name: "Find a tutor" })).toHaveAttribute("href", "/tutors");
    for (const name of ["Subjects", "Exam preparation", "Usual one-on-one hours", "In-person teaching"]) {
      expect(screen.queryByRole("heading", { name })).not.toBeInTheDocument();
    }
  });

  it("says the page isn't available for an unknown or unpublished handle", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue(null);
    renderPage("/tutors/nobody");

    expect(await screen.findByRole("heading", { name: "This page isn't available" })).toBeInTheDocument();
  });

  it("hides the join form when the tutor doesn't take join requests", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue({ ...PROFILE, joinRequestsEnabled: false });
    renderPage();

    await screen.findByRole("heading", { name: "Ada's Maths" });
    expect(screen.queryByRole("heading", { name: "Request to join" })).not.toBeInTheDocument();
  });

  it("sends a join request and thanks the visitor", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue(PROFILE);
    vi.mocked(publicTutorsApi.submitJoinRequest).mockResolvedValue(undefined);
    renderPage();

    await userEvent.type(await screen.findByLabelText("Your name"), "Bola Ade");
    await userEvent.type(screen.getByLabelText("Email"), "bola@example.com");
    await userEvent.type(screen.getByLabelText("Message"), "For my son, SS2.");
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(publicTutorsApi.submitJoinRequest).toHaveBeenCalledWith("ada-maths", {
      name: "Bola Ade",
      email: "bola@example.com",
      phone: null,
      message: "For my son, SS2.",
      website: "",
      captchaToken: null,
    });
    expect(await screen.findByText(/Ada's Maths has your request/)).toBeInTheDocument();
  });

  it("shows the server's error when a request is refused", async () => {
    vi.mocked(publicTutorsApi.getPublicTutor).mockResolvedValue(PROFILE);
    vi.mocked(publicTutorsApi.submitJoinRequest).mockRejectedValue(
      new ApiError(400, "The CAPTCHA check failed. Please try again."),
    );
    renderPage();

    await userEvent.type(await screen.findByLabelText("Your name"), "Bola");
    await userEvent.type(screen.getByLabelText("Email"), "bola@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(await screen.findByText("The CAPTCHA check failed. Please try again.")).toBeInTheDocument();
  });
});
