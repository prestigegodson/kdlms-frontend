import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { confirmEmailVerification, VERIFICATION_SIGN_IN_REQUIRED } from "@/api/auth";
import { ApiError } from "@/api/client";
import { can } from "@/auth/permissions";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { AuthLayout } from "@/features/auth/AuthLayout";
import { homePathForRole } from "@/routes/roleHome";
import { type AuthenticatedUser, useAuthStore } from "@/stores/authStore";

type Status = { kind: "verifying" } | { kind: "done" } | { kind: "signInRequired"; message: string } | { kind: "error"; message: string };

/**
 * Lands from the link in the verification email ({appBaseUrl}/verify-email?token=...). Confirms
 * the token as soon as the page opens, then - if this browser is signed in - refreshes the
 * session so the token's email-unverified gate drops and the portal's banner clears.
 * A learner's link only counts while signed in to that account (anyone can sign up with someone
 * else's email), so a signed-out learner is sent to sign in and brought back here.
 */
export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const token = searchParams.get("token") ?? "";
  const user = useAuthStore((state) => state.user);
  const hydrated = useAuthStore((state) => state.hydrated);
  const refreshSession = useAuthStore((state) => state.refreshSession);
  const [status, setStatus] = useState<Status>(
    token ? { kind: "verifying" } : { kind: "error", message: "This verification link is incomplete." },
  );
  // Strict mode mounts effects twice in development; a token is single use, so confirm it once.
  const attempted = useRef(false);

  useEffect(() => {
    if (!token || !hydrated || attempted.current) {
      return;
    }
    attempted.current = true;
    confirmEmailVerification(token, isLearner(useAuthStore.getState().user))
      .then(async () => {
        if (useAuthStore.getState().refreshToken) {
          await refreshSession();
        }
        setStatus({ kind: "done" });
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.problem?.type === VERIFICATION_SIGN_IN_REQUIRED) {
          setStatus({ kind: "signInRequired", message: error.message });
          return;
        }
        setStatus({
          kind: "error",
          message: error instanceof ApiError ? error.message : "This verification link is invalid or has expired.",
        });
      });
  }, [token, hydrated, refreshSession]);

  const continuePath = !user ? "/login" : isLearner(user) ? "/learner/mock-exams" : homePathForRole(user.role);

  return (
    <AuthLayout title="Verify your email">
      <div className="mt-6 space-y-4">
        {status.kind === "verifying" && (
          <div className="flex items-center justify-center gap-2 text-sm text-slate-600">
            <Spinner /> Verifying your email…
          </div>
        )}
        {status.kind === "done" && <Alert variant="success">Your email address is verified. You're all set.</Alert>}
        {status.kind === "error" && (
          <Alert variant="error">
            {status.message} Sign in and use "Resend email" on the banner to get a fresh link.
          </Alert>
        )}
        {status.kind === "signInRequired" && (
          <>
            <Alert variant="info">{status.message}</Alert>
            <Button
              className="w-full"
              onClick={() =>
                navigate("/login", {
                  replace: true,
                  state: { from: { pathname: location.pathname, search: location.search } },
                })
              }
            >
              Sign in to finish verifying
            </Button>
          </>
        )}
        {(status.kind === "done" || status.kind === "error") && (
          <Button className="w-full" onClick={() => navigate(continuePath, { replace: true })}>
            {user ? "Continue" : "Go to sign in"}
          </Button>
        )}
        {!user && status.kind === "error" && (
          <Link to="/tutors/signup" className="block text-center text-sm font-medium text-brand-500 hover:text-brand-600">
            Create a tutor account
          </Link>
        )}
      </div>
    </AuthLayout>
  );
}

function isLearner(user: AuthenticatedUser | null): boolean {
  return can.viewLearnerPortal(user?.role);
}
