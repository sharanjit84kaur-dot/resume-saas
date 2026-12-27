export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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
  `Notes: ${String(about || "").slice(0, 2500)}`,
].join("\n");


        const apiRes = await fetch(
          "https://" +
  "generativelanguage" +
  ".googleapis.com" +
  "/v1beta/models/gemini-3.5-flash-lite:generateContent",


          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": env.GEMINI_API_KEY,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
            }),
          }
        );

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
  },
};
