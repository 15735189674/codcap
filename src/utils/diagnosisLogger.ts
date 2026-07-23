import fs from "fs";
import path from "path";

export function appendGuardLog(msg: string): void {
  try {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const dateStr = `${year}-${month}-${day}`;
    const logDir = path.join(process.cwd(), "logs");
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    const logFilePath = path.join(logDir, `guard_${dateStr}.log`);
    fs.appendFileSync(logFilePath, `${now.toISOString()} ${msg}\n`, "utf8");
  } catch (err: any) {
    console.error("[v3.9 GUARD] Guard log append failed:", err.message || err);
  }
}

export function writeRawDiagnosisLog(rawText: string, parsed: any): void {
  try {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const dateStr = `${year}-${month}-${day}`;
    const logDir = path.join(process.cwd(), "logs");
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    const logFilePath = path.join(logDir, `raw_diagnosis_${dateStr}.jsonl`);
    const logPayload = {
      timestamp: now.toISOString(),
      rawText: rawText,
      parsed: parsed
    };
    fs.appendFileSync(logFilePath, JSON.stringify(logPayload) + "\n", "utf8");
  } catch (logErr: any) {
    console.error("[v3.9 GUARD] Raw log append failed:", logErr.message || logErr);
  }
}
