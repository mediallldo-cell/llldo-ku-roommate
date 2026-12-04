import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt" },
  callbacks: {
    async signIn({ profile }) {
      const email = profile?.email?.trim().toLowerCase();
      if (!email || !email.endsWith("@ku.th")) return false;

      const allowedEmails = process.env.ALLOWED_EMAILS;
      if (allowedEmails !== undefined) {
        return allowedEmails
          .split(",")
          .map((value) => value.trim().toLowerCase())
          .filter(Boolean)
          .includes(email);
      }

      const domain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
      return !domain || email.endsWith("@" + domain);
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        (session.user as typeof session.user & { id: string }).id = token.sub;
      }
      return session;
    }
  }
});
