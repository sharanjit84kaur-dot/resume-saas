const TINY_BLUE_PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
  ),
  (c) => c.charCodeAt(0)
);

const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function hashPassword(password, saltHex) {
  const salt = saltHex
    ? fromHex(saltHex)
    : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256
  );
  return toHex(salt) + ":" + toHex(new Uint8Array(bits));
}

async function verifyPassword(password, stored) {
  const parts = String(stored || "").split(":");
  if (parts.length !== 2) return false;
  const check = await hashPassword(password, parts[0]);
  return check === stored;
}

function readSessionToken(request) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(/(?:^|;\s*)rf_session=([a-f0-9]+)/);
  return match ? match[1] : "";
}

function sessionCookie(token, maxAge) {
  return (
    "rf_session=" +
    token +
    "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
    maxAge
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
 if (url.pathname === "/api/resume") {
   if (!env.DB) {
     return Response.json(
       { error: "D1 binding DB is not configured." },
       { status: 500 }
     );
   }
   const token = readSessionToken(request);
   if (!token) {
     return Response.json({ error: "Not signed in." }, { status: 401 });
   }
   const now = Math.floor(Date.now() / 1000);
   const session = await env.DB.prepare(
     "SELECT user_id FROM sessions WHERE token = ? AND expires_at > ?"
   )
     .bind(token, now)
     .first();
   if (!session) {
     return Response.json({ error: "Session expired." }, { status: 401 });
   }

   if (request.method === "GET") {
     const row = await env.DB.prepare(
       "SELECT data_json, updated_at FROM resumes WHERE user_id = ?"
     )
       .bind(session.user_id)
       .first();
     return Response.json({
       data: row ? JSON.parse(row.data_json) : null,
       updated_at: row ? row.updated_at : null
     });
   }

   if (request.method === "POST") {
     try {
       const payload = JSON.stringify(await request.json());
       if (payload.length > 50000) {
         return Response.json(
           { error: "Resume data is too large." },
           { status: 413 }
         );
       }
       await env.DB.prepare(
         "INSERT INTO resumes (user_id, data_json, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET data_json = excluded.data_json, updated_at = CURRENT_TIMESTAMP"
       )
         .bind(session.user_id, payload)
         .run();
       return Response.json({ ok: true });
     } catch (err) {
       return Response.json({ error: err.message }, { status: 500 });
     }
   }
 }

    if (request.method === "GET" && url.pathname === "/manifest.json") {
      return Response.json(
        {
          name: "ResumeFlow",
          short_name: "ResumeFlow",
          description: "AI resume builder and ATS keyword checker.",
          start_url: "/",
          display: "standalone",
          orientation: "portrait",
          background_color: "#ffffff",
          theme_color: "#2563eb",
          icons: [
            {
              src: "/icon-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any"
            },
            {
              src: "/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any"
            }
          ]
        },
        {
          headers: {
            "Content-Type": "application/manifest+json; charset=utf-8",
            "Cache-Control": "no-store"
          }
        }
      );
    }
    if (request.method === "GET" && url.pathname === "/privacy") {
      const html =
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>" +
        "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
        "<title>Looma Privacy Policy</title></head>" +
        "<body style='font-family:system-ui,sans-serif;max-width:680px;margin:40px auto;padding:0 20px;line-height:1.6;color:#0f172a'>" +
        "<h1>Looma Privacy Policy</h1>" +
        "<p><strong>Local storage:</strong> Resume drafts, job tracker entries, and design settings auto-save in your browser on your device.</p>" +
        "<p><strong>Optional accounts:</strong> If you sign up or log in, your email address, salted PBKDF2 password hash, session token, and synced resume JSON are stored in Cloudflare D1.</p>" +
        "<p><strong>AI bullet rewriting:</strong> When you click AI Rewrite Bullets, the role, skills, and notes you submit are sent to Google's Gemini API to generate rewritten text.</p>" +
        "<p><strong>Deleting data:</strong> Use Clear Saved Data in the app to remove local drafts, or log out to clear your active session cookie.</p>" +
        "<p><a href='/'>Back to Looma</a></p></body></html>";
      return new Response(html, {
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/icon-192.png" || url.pathname === "/icon-512.png")
    ) {
      return new Response(TINY_BLUE_PNG, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store"
        }
      });
    }

    if (request.method === "GET" && url.pathname === "/sw.js") {
      return new Response("self.addEventListener('fetch', function () {});", {
        headers: {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }

    if (url.pathname.startsWith("/api/auth/")) {
      if (!env.DB) {
        return Response.json(
          { error: "D1 binding DB is not configured." },
          { status: 500 }
        );
      }

      if (request.method === "GET" && url.pathname === "/api/auth/me") {
        const token = readSessionToken(request);
        if (!token) return Response.json({ user: null });
        const now = Math.floor(Date.now() / 1000);
        const row = await env.DB.prepare(
          "SELECT users.id, users.email FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token = ? AND sessions.expires_at > ?"
        )
          .bind(token, now)
          .first();
        return Response.json({ user: row || null });
      }

      if (request.method === "POST" && url.pathname === "/api/auth/logout") {
        const token = readSessionToken(request);
        if (token) {
          await env.DB.prepare("DELETE FROM sessions WHERE token = ?")
            .bind(token)
            .run();
        }
        return Response.json(
          { ok: true },
          { headers: { "Set-Cookie": sessionCookie("", 0) } }
        );
      }

      if (
        request.method === "POST" &&
        (url.pathname === "/api/auth/signup" || url.pathname === "/api/auth/login")
      ) {
        try {
          const body = await request.json();
          const email = String(body.email || "").trim().toLowerCase();
          const password = String(body.password || "");
          if (!email.includes("@") || password.length < 6) {
            return Response.json(
              { error: "Enter a valid email and a password of at least 6 characters." },
              { status: 400 }
            );
          }

          let userId = null;
          if (url.pathname === "/api/auth/signup") {
            const exists = await env.DB.prepare(
              "SELECT id FROM users WHERE email = ?"
            )
              .bind(email)
              .first();
            if (exists) {
              return Response.json(
                { error: "An account with this email already exists." },
                { status: 409 }
              );
            }
            const hash = await hashPassword(password);
            const inserted = await env.DB.prepare(
              "INSERT INTO users (email, password_hash) VALUES (?, ?)"
            )
              .bind(email, hash)
              .run();
            userId = inserted.meta.last_row_id;
          } else {
            const user = await env.DB.prepare(
              "SELECT id, password_hash FROM users WHERE email = ?"
            )
              .bind(email)
              .first();
            if (!user || !(await verifyPassword(password, user.password_hash))) {
              return Response.json(
                { error: "Invalid email or password." },
                { status: 401 }
              );
            }
            userId = user.id;
          }

          const token = toHex(crypto.getRandomValues(new Uint8Array(24)));
          const maxAge = 60 * 60 * 24 * 14;
          const expiresAt = Math.floor(Date.now() / 1000) + maxAge;
          await env.DB.prepare(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)"
          )
            .bind(token, userId, expiresAt)
            .run();

          return Response.json(
            { user: { id: userId, email } },
            { headers: { "Set-Cookie": sessionCookie(token, maxAge) } }
          );
        } catch (err) {
          return Response.json({ error: err.message }, { status: 500 });
        }
      }
    }

    if (request.method === "POST" && url.pathname === "/api/rewrite") {
      try {
        if (!env.GEMINI_API_KEY) {
          return Response.json(
            { error: "GEMINI_API_KEY is missing in Runtime Variables." },
            { status: 500 }
          );
        }

        const { role, skills, about } = await request.json();
        const prompt = [
          "Rewrite the candidate's education and projects into clean, ATS-friendly resume lines.",
          "Do NOT include any intro sentence, outro sentence, markdown stars (**), or hashtags (#).",
          "Use plain uppercase section labels (EDUCATION, PROJECTS) and start bullets with '- '.",
          "Use ONLY facts provided below. Never invent numbers, percentages, dates, or employers.",
          `Target Role: ${String(role || "").slice(0, 150)}`,
          `Skills: ${String(skills || "").slice(0, 400)}`,
          `Notes: ${String(about || "").slice(0, 2500)}`
        ].join("\n");

        const endpoint =
          "https://" +
          "generativelanguage" +
          ".googleapis.com" +
          "/v1beta/models/gemini-3.5-flash-lite:generateContent";

        const apiRes = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }]
          })
        });

        const data = await apiRes.json();
        if (!apiRes.ok) {
          return Response.json(
            { error: data?.error?.message || "Gemini API error" },
            { status: 502 }
          );
        }

        const rewritten =
          data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
        return Response.json({ rewritten });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};
