import { AuthCard } from "@/components/auth-card";

const NOTICES: Record<string, string> = {
  confirmed: "Your email is confirmed. Log in to continue.",
  "link-failed": "That link did not work. Log in, or create your account again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;
  return <AuthCard mode="login" notice={notice && NOTICES[notice]} />;
}
