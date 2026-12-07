import AuthForm from "../../components/auth/AuthForm";
import AuthHeading from "../AuthHeading";

export default function SignUpPage() {
  return (
    <>
      <AuthHeading
        title="Create your BRIDGE account"
        subtitle="An account lets you save analyses and share them with a mentor. Everything else works without one."
      />
      <AuthForm mode="sign-up" />
    </>
  );
}
