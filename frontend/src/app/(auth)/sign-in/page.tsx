import AuthForm from "../../components/auth/AuthForm";
import AuthHeading from "../AuthHeading";

const NOTICES: Record<string, string> = {
  confirmed: "Your email is confirmed. Sign in to continue.",
  confirm_failed: "The confirmation link did not work. It may have expired. Sign in, or sign up again.",
  confirm_elsewhere: "Your email link was opened. If you signed up in another browser or on another device, sign in here with your email and password.",
  signed_out: "You are signed out.",
};

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { notice } = await searchParams;
  const key = typeof notice === "string" ? notice : "";
  return (
    <>
      <AuthHeading
        title="Sign in to BRIDGE"
        subtitle="Sign in to save your analyses and share them with a mentor. You can still use BRIDGE without an account."
      />
      <AuthForm mode="sign-in" notice={NOTICES[key] ?? null} />
    </>
  );
}
