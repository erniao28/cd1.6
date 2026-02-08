
import { GoogleGenAI, Type } from "@google/genai";
import { Quotation, MaturityInfo } from "../types";

const SYSTEM_INSTRUCTION = `你是一个专业的金融数据处理助手，专门负责解析 NCD (同业存单) 一级市场报价信息。
你的任务是将杂乱的文本解析为标准化的 JSON 数据结构。

【分类规则】:
1. BIG: 大行(工商、农业、中国、建设、交通、邮储)及股份制(中信、光大、华夏、广发、平安、招商、浦发、兴业、浙商、渤海、恒丰)。
2. AAA: AAA级城商行或农商行。
3. AAplus: AA+级银行。
4. AA_BELOW: AA级及以下银行。

【解析要求】:
- 期限 (Tenor): 必须归一化为 1M, 3M, 6M, 9M, 1Y。
- 利率 (Yield): 仅返回数字字符串，如 "1.62"，不要带百分号。
- 银行名称 (BankName): 提取简称或全称。
- 评级 (Rating): 提取如 AAA, AA+。
- 如果信息不全，请根据上下文推断或保留为空字符串。
- 严格遵循指定的 JSON Schema 格式输出。`;

export async function parseMaturityDates(text: string): Promise<MaturityInfo[]> {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: `请从以下文本中提取 NCD 到期日基准。
    文本示例: "(1M 到期日 2025/10/16 周四)"
    请提取 tenor, date, weekday。
    待处理文本: ${text}`,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            tenor: { type: Type.STRING },
            date: { type: Type.STRING },
            weekday: { type: Type.STRING }
          },
          required: ["tenor", "date", "weekday"]
        }
      }
    }
  });
  return JSON.parse(response.text || "[]");
}

export async function parseQuotations(text: string, defaultWeekday: string): Promise<Partial<Quotation>[]> {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: `解析以下报价文本。
    默认起息星期: ${defaultWeekday}
    
    标准格式参考: "兴业银行 AAA 周一 6M 1.62%" 或 "工行 1y 1.65"
    
    待处理文本:
    ${text}`,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            bankName: { type: Type.STRING },
            rating: { type: Type.STRING },
            category: { type: Type.STRING, enum: ['BIG', 'AAA', 'AAplus', 'AA_BELOW'] },
            tenor: { type: Type.STRING },
            yieldRate: { type: Type.STRING },
            volume: { type: Type.STRING },
            remarks: { type: Type.STRING },
            weekday: { type: Type.STRING }
          },
          required: ["bankName", "tenor", "yieldRate", "category"]
        }
      }
    }
  });

  const resultText = response.text;
  if (!resultText) return [];
  
  try {
    return JSON.parse(resultText);
  } catch (e) {
    console.error("JSON 解析失败，原始响应:", resultText);
    throw new Error("AI 返回的数据格式不正确，请稍后再试。");
  }
}
