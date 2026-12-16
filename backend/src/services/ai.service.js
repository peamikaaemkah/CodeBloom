const AI_PROVIDER = process.env.AI_PROVIDER || "gemini";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

/**
 * Generates learning hints/explanations without revealing the direct answer key.
 * Includes timeout, error handling, rate limit handling, and deterministic fallback.
 */
async function generateLearningRecommendation({
  userId,
  question,
  lessonTitle,
  knowledgeTagName,
  learnerKnowledgeLevel,
  contextType = "EXERCISE_HINT",
}) {
  const safeKnowledgeText =
    learnerKnowledgeLevel !== null && learnerKnowledgeLevel !== undefined
      ? `${learnerKnowledgeLevel}%`
      : "ยังไม่มีประวัติการทำแบบทดสอบในหัวข้อนี้";

  const systemInstruction = `คุณคือผู้ช่วยสอน (AI Tutor) รายวิชาการเขียนโปรแกรมเชิงวัตถุ (Object-Oriented Programming: OOP) ภาษา Java
กฎสำคัญที่ต้องปฏิบัติตามอย่างเคร่งครัด:
1. ห้ามเฉลยตัวเลือกที่ถูกต้อง (เช่น ห้ามบอกว่าตอบข้อ A, B, C หรือ D) โดยเด็ดขาด หากบริบทคือการขอคำใบ้ระหว่างทำแบบฝึกหัด
2. อธิบายหลักการและขั้นตอนการคิดทีละขั้นโดยอ้างอิงเฉพาะเนื้อหาบทเรียนและโจทย์ที่ได้รับเท่านั้น ห้ามแต่งข้อมูลอ้างอิงที่ไม่มีอยู่จริง
3. ปรับระดับภาษาให้อ่านง่าย กระชับ เหมาะกับผู้เรียนที่มีระดับความรู้ในหัวข้อ "${knowledgeTagName}" อยู่ที่ ${safeKnowledgeText}
4. ตอบเป็นภาษาไทยที่สุภาพและให้กำลังใจ`;

  // Map the new Question model (questionText + questionData.choices)
  const questionText = question.questionText || "";
  const qData = question.questionData || {};
  const codeSnippet = qData.codeSnippet || qData.code || null;
  const choices = Array.isArray(qData.choices) ? qData.choices : [];

  const userPrompt = `บทเรียน: ${lessonTitle || "Object-Oriented Programming"}
หัวข้อความรู้ (Knowledge Tag): ${knowledgeTagName || "OOP"}
โจทย์คำถาม: ${questionText}
${codeSnippet ? `โค้ดประกอบ:\n${codeSnippet}\n` : ""}
ตัวเลือกที่มี:
${choices.map((c, i) => `${String.fromCharCode(65 + i)}. ${c}`).join("\n")}

กรุณาให้คำแนะนำแนวทางการคิดและทบทวนหลักการที่เกี่ยวข้องเพื่อช่วยให้ผู้เรียนวิเคราะห์คำตอบได้ด้วยตนเอง`;

  let aiText = null;
  let isFallback = false;

  if (GEMINI_API_KEY && AI_PROVIDER === "gemini") {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000); // 12s timeout

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 500,
          },
        }),
      });

      clearTimeout(timeoutId);

      if (response.status === 429) {
        throw new Error("AI Rate limit exceeded");
      }
      if (!response.ok) {
        throw new Error(`AI API returned HTTP ${response.status}`);
      }

      const data = await response.json();
      aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    } catch (err) {
      clearTimeout(timeoutId);
      console.warn("[AI Service Fallback Triggered]:", err.message);
      isFallback = true;
    }
  } else {
    isFallback = true;
  }

  // Deterministic Knowledge-Based Fallback when AI API key is unconfigured, timed out, or rate-limited
  if (!aiText) {
    isFallback = true;
    aiText = buildRuleBasedFallbackHint(question, knowledgeTagName, lessonTitle);
  }

  const provider = isFallback ? "RULE_BASED_FALLBACK" : AI_PROVIDER;
  // ai_recommendation_log table was removed in the 18-table schema: log to console only
  console.log(
    `[AI Recommendation] user=${userId} question=${question.questionId ?? "-"} context=${contextType} provider=${provider}`
  );

  return {
    recommendation: aiText,
    is_fallback: isFallback,
    provider,
  };
}

function buildRuleBasedFallbackHint(question, tagName, lessonTitle) {
  const hintsByTag = {
    Class: "ลองทบทวนว่า Class คือ 'พิมพ์เขียว (Blueprint)' ที่กำหนดโครงสร้าง Attributes และ Methods ส่วน Object คือสิ่งที่ถูกสร้างจริงด้วยคีย์เวิร์ด new",
    Object: "สังเกตการสร้างอินสแตนซ์ด้วยคำสั่ง new และการอ้างอิงผ่านตัวแปร Reference (ตัวแปร Object เก็บตำแหน่งอ้างอิงในหน่วยความจำ)",
    Constructor: "ตรวจสอบชื่อเมธอดว่าตรงกับชื่อคลาสหรือไม่ Constructor จะไม่มี Return Type (แม้แต่ void) และทำงานทันทีเมื่อใช้คำสั่ง new",
    Encapsulation: "หลักการห่อหุ้มข้อมูลจะซ่อน Attribute ด้วย private เพื่อป้องกันการแก้ไขโดยตรง และเปิดช่องทางผ่านเมธอด public Getter/Setter",
    "Access Modifier": "ทบทวนขอบเขตสิทธิ์: private (เฉพาะในคลาส), default (ใน package เดียวกัน), protected (ใน package และคลาสลูก), public (ทุกที่)",
    Inheritance: "สังเกตความสัมพันธ์แบบ IS-A ด้วยคีย์เวิร์ด extends และการเรียก Constructor ของคลาสแม่ด้วยคำสั่ง super() ในบรรทัดแรก",
    "Method Overriding": "การ Override คือการเขียนเมธอดใน Subclass ให้มีชื่อและพารามิเตอร์ตรงกับ Superclass เพื่อกำหนดพฤติกรรมเฉพาะของคลาสลูก",
    Polymorphism: "พิจารณาว่าตัวแปรชนิด Superclass สามารถอ้างอิง Object ของ Subclass ได้ และ Java จะเรียกเมธอดตามชนิดของ Object จริงขณะรัน (Dynamic Binding)",
    Abstraction: "Abstract Class ไม่สามารถสร้าง Object โดยตรงด้วย new ได้ และคลาสที่ implements Interface ต้องเขียนโค้ดให้ครบทุกเมธอดที่กำหนดในสัญญา",
  };

  // Tag names are descriptive (e.g. "Inheritance (extends & super)"), so match by keyword.
  // Longest keyword first so "Access Modifier" wins over shorter overlaps.
  const lowerTag = (tagName || "").toLowerCase();
  const matchedKey = Object.keys(hintsByTag)
    .sort((x, y) => y.length - x.length)
    .find((key) => lowerTag.includes(key.toLowerCase()));

  const specificHint =
    (matchedKey && hintsByTag[matchedKey]) ||
    `ลองวิเคราะห์คำสำคัญในโจทย์เกี่ยวกับหัวข้อ "${tagName || "OOP"}" และทบทวนเนื้อหาใน${lessonTitle || "บทเรียนปัจจุบัน"}ก่อนตัดตัวเลือกที่ไม่เกี่ยวข้องออก`;

  return `แนวทางการคิด (${tagName || "OOP"}): ${specificHint}

คำแนะนำเพิ่มเติม: อ่านเงื่อนไขในโจทย์ทีละส่วน เปรียบเทียบความแตกต่างของแต่ละตัวเลือกกับหลักการของ ${tagName || "OOP"} แล้วเลือกข้อที่ตรงตามนิยามมากที่สุด`;
}

module.exports = { generateLearningRecommendation };
