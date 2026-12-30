import { type FormEvent, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { getErrorMessage } from "@/api/client";
import { registerLearner } from "@/api/learners";
import { can } from "@/auth/permissions";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { AuthLayout } from "@/features/auth/AuthLayout";
import { GoogleSignInButton, OrDivider } from "@/features/auth/GoogleSignInButton";
import { TurnstileWidget } from "@/features/auth/TurnstileWidget";
import { homePathForRole } from "@/routes/roleHome";
import { useAuthStore } from "@/stores/authStore";

const LEARNER_MOCK_EXAMS_PATH = "/learner/mock-exams";

/**
 * Public learner sign-up. On success the learner is signed in straight away and lands on the mock
 * they came from (`state.from`, as `LoginPage` has it) or Mock exams, where a banner asks them to verify their email - every write is refused server-side until
 * they do. A CAPTCHA token is single-use, so the widget is remounted after every failed submit.
 */
export function MockExamsSignupPage() {
  const user = useAuthStore((state) => state.user);
  const hydrated = useAuthStore((state) => state.hydrated);
  const login = useAuthStore((state) => state.login);
  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: { pathname: string } } | null)?.from;
  const destination = from?.pathname ?? LEARNER_MOCK_EXAMS_PATH;
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  if (!hydrated) {
    return null;
  }
  if (can.viewMockExams(user?.role)) {
    return <Navigate to={destination} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await registerLearner({ email, password, firstName, lastName, captchaToken });
      // Learners always sign in on the platform's own host, never a school subdomain.
      await login(email, password, null);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, "We couldn't create your account. Please try again."));
      setSubmitting(false);
      setCaptchaToken(null);
      setCaptchaKey((key) => key + 1);
    }
  }

  async function handleGoogleCredential(idToken: string) {
    setSubmitting(true);
    setError(null);
    try {
      const signedIn = await loginWithGoogle(idToken, "LEARNER_SIGNUP", null);
      // A Google account already linked to another kind of account is simply signed in to it.
      navigate(can.viewMockExams(signedIn.role) ? destination : homePathForRole(signedIn.role), {
        replace: true,
      });
    } catch (err) {
      setError(getErrorMessage(err, "We couldn't sign you up with Google. Please try again."));
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Practise with mock exams"
      description="Take timed mock exams, see the answers explained, and find out which topics to work on. Create your account to start."
    >
      <div className="mt-6">
        <GoogleSignInButton
          mode="signup"
          onCredential={handleGoogleCredential}
          after={<OrDivider />}
        />
      </div>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="First name" htmlFor="learner-first-name">
            <Input
              id="learner-first-name"
              autoComplete="given-name"
              required
              maxLength={100}
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
          </FormField>
          <FormField label="Last name" htmlFor="learner-last-name">
            <Input
              id="learner-last-name"
              autoComplete="family-name"
              required
              maxLength={100}
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
          </FormField>
        </div>
        <FormField label="Email" htmlFor="learner-email">
          <Input
            id="learner-email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            required
            maxLength={255}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>
        <FormField label="Password" htmlFor="learner-password" description="At least 8 characters.">
          <PasswordInput
            id="learner-password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        <TurnstileWidget
          key={captchaKey}
          onToken={setCaptchaToken}
          onAvailable={setCaptchaRequired}
        />
        <Button
          type="submit"
          loading={submitting}
          disabled={captchaRequired && !captchaToken}
          className="w-full"
        >
          {submitting ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link
          to="/login"
          state={{ from: { pathname: destination, search: "" } }}
          className="font-medium text-brand-500 hover:text-brand-600"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
