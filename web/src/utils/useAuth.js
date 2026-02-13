import { useCallback } from "react";
import { signIn, signOut } from "@auth/create/react";

function resolveCallbackUrl(defaultCallbackUrl, options) {
  const fromOptions = options?.callbackUrl;
  if (typeof fromOptions === "string" && fromOptions.length > 0) {
    return fromOptions;
  }
  if (typeof defaultCallbackUrl === "string" && defaultCallbackUrl.length > 0) {
    return defaultCallbackUrl;
  }
  return "/";
}

async function signInWithCredentialsDirect(
  providerId,
  options,
  defaultCallbackUrl,
) {
  const callbackUrl = resolveCallbackUrl(defaultCallbackUrl, options);
  const email = typeof options?.email === "string" ? options.email : "";
  const password =
    typeof options?.password === "string" ? options.password : "";
  const shouldRedirect = options?.redirect !== false;

  const body = new URLSearchParams();
  body.set("email", email);
  body.set("password", password);
  body.set("callbackUrl", callbackUrl);
  body.set("redirect", "false");
  body.set("json", "true");

  const response = await fetch(`/api/auth/callback/${providerId}`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Auth-Return-Redirect": "1",
    },
    body: body.toString(),
  });

  const rawText = await response.text().catch(() => "");
  let payload = null;
  try {
    payload = rawText ? JSON.parse(rawText) : null;
  } catch {
    payload = null;
  }

  const isError = !response.ok || !!payload?.error;
  if (isError) {
    const err = new Error(payload?.error || "ログインに失敗しました。");
    err.status = response.status;
    err.payload = payload;
    throw err;
  }

  const redirectTo =
    (payload && typeof payload.url === "string" && payload.url) ||
    (response.redirected && response.url ? response.url : null) ||
    callbackUrl;

  if (shouldRedirect && typeof window !== "undefined" && redirectTo) {
    window.location.href = redirectTo;
  }

  return payload || { ok: true, url: redirectTo };
}

function shouldFallbackToDirect(error) {
  const message = error?.message ? String(error.message) : "";
  return (
    message.includes("Unexpected end of JSON input") ||
    message.includes("ClientFetchError") ||
    message.includes("Failed to execute") ||
    message.includes("/api/auth/csrf")
  );
}

function useAuth() {
  const callbackUrl =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("callbackUrl")
      : null;

  const signInWithCredentials = useCallback(
    async (options) => {
      try {
        return await signIn("credentials-signin", {
          ...options,
          callbackUrl: callbackUrl ?? options.callbackUrl,
        });
      } catch (error) {
        if (!shouldFallbackToDirect(error)) throw error;
        return signInWithCredentialsDirect(
          "credentials-signin",
          options || {},
          callbackUrl,
        );
      }
    },
    [callbackUrl],
  );

  const signUpWithCredentials = useCallback(
    async (options) => {
      try {
        return await signIn("credentials-signup", {
          ...options,
          callbackUrl: callbackUrl ?? options.callbackUrl,
        });
      } catch (error) {
        if (!shouldFallbackToDirect(error)) throw error;
        return signInWithCredentialsDirect(
          "credentials-signup",
          options || {},
          callbackUrl,
        );
      }
    },
    [callbackUrl],
  );

  const signInWithGoogle = useCallback(
    (options) => {
      return signIn("google", {
        ...options,
        callbackUrl: callbackUrl ?? options.callbackUrl,
      });
    },
    [callbackUrl],
  );
  const signInWithFacebook = useCallback((options) => {
    return signIn("facebook", options);
  }, []);
  const signInWithTwitter = useCallback((options) => {
    return signIn("twitter", options);
  }, []);
  const signInWithApple = useCallback(
    (options) => {
      return signIn("apple", {
        ...options,
        callbackUrl: callbackUrl ?? options.callbackUrl,
      });
    },
    [callbackUrl],
  );

  return {
    signInWithCredentials,
    signUpWithCredentials,
    signInWithGoogle,
    signInWithFacebook,
    signInWithTwitter,
    signInWithApple,
    signOut,
  };
}

export default useAuth;
