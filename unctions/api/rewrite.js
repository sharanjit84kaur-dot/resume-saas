export async function onRequestPost(context) {
  try {
    const apiKey = context.env.GEMINI_API_KEY;
    if (!apiKey) {
      return Response.json(
        { error: "GEMINI_API_KEY is not set on the server yet." },
        { status: 500 }
      );
    }

    const { role, skills, about } = await context.request.json();
    const prompt = [
      "Rewrite the candidate's education and projects into crisp, ATS-friendly resume bullets.",
      "Use ONLY facts provided below. Never invent numbers, percentages, dates, or employers.",
      `Target Role: ${String(role || "").slice(0, 150)}`,
      `Skills: ${String(skills || "").slice(0, 400)}`,
      `Notes: ${String(about || "").slice(0, 2500)}`,
    ].join("\n");

  const url =
  "https://googleapis.com";


    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    });

    const data = await resp.json();
    if (!resp.ok) {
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
