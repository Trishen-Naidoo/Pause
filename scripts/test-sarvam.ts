import "dotenv/config";
import { SarvamAIClient } from "sarvamai";

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  throw new Error("SARVAM_API_KEY is not set in the environment.");
}

const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });

const response = await client.chat.completions({
  model: "sarvam-105b",
  messages: [
    { role: "user", content: "In one calm sentence, why is pausing before a purchase helpful?" },
  ],
});

console.log(response.choices[0]?.message?.content ?? "");
