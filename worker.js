export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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
            "Content-Type": "application/manifest+json; charset=utf-8"
          }
        }
      );
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/icon-192.png" || url.pathname === "/icon-512.png")
    ) {
      const size = url.pathname === "/icon-512.png" ? 512 : 192;
      const rowLen = 1 + size * 4;
      const raw = new Uint8Array(rowLen * size);
      for (let y = 0; y < size; y++) {
        const base = y * rowLen;
        raw[base] = 0;
        for (let x = 0; x < size; x++) {
          const p = base + 1 + x * 4;
          raw[p] = 37;
          raw[p + 1] = 99;
          raw[p + 2] = 235;
          raw[p + 3] = 255;
        }
      }
      const cs = new CompressionStream("deflate");
      const writer = cs.writable.getWriter();
      writer.write(raw);
      writer.close();
      const idat = new Uint8Array(await new Response(cs.readable).arrayBuffer());

      const crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
      const crc32 = (buf) => {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) {
          c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        }
        return (c ^ 0xffffffff) >>> 0;
      };
      const u32 = (v) =>
        new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
      const chunk = (type, data) => {
        const t = new TextEncoder().encode(type);
        const body = new Uint8Array(t.length + data.length);
        body.set(t, 0);
        body.set(data, t.length);
        const out = new Uint8Array(4 + body.length + 4);
        out.set(u32(data.length), 0);
        out.set(body, 4);
        out.set(u32(crc32(body)), 4 + body.length);
        return out;
      };

      const ihdr = new Uint8Array(13);
      ihdr.set(u32(size), 0);
      ihdr.set(u32(size), 4);
      ihdr.set([8, 6, 0, 0, 0], 8);

      const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      const c1 = chunk("IHDR", ihdr);
      const c2 = chunk("IDAT", idat);
      const c3 = chunk("IEND", new Uint8Array(0));
      const png = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
      let off = 0;
      for (const part of [sig, c1, c2, c3]) {
        png.set(part, off);
        off += part.length;
      }
      return new Response(png, {
        headers: { "Content-Type": "image/png" }
      });
    }

    if (request.method === "GET" && url.pathname === "/icon.svg") {
      const ns = "http://" + "www." + "w3.org/2000/svg";
      const svg =
        '<svg xmlns="' + ns + '" width="512" height="512" viewBox="0 0 512 512">' +
        '<rect width="512" height="512" rx="96" fill="#2563eb"/>' +
        '<text x="256" y="330" text-anchor="middle" font-family="Arial,sans-serif" font-size="260" font-weight="700" fill="#ffffff">R</text>' +
        "</svg>";
      return new Response(svg, {
        headers: { "Content-Type": "image/svg+xml" }
      });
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
