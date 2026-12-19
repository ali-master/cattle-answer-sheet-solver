import { createApp } from "../src/index";
createApp(async (_, __, ___, progress) => {
  progress?.("receive", 2);
  if (progress) await Bun.sleep(350);
  return {
  answers: [
    { question: 4, value: 2, status: "answered" },
    { question: 5, value: 3, status: "answered" },
    { question: 6, value: null, status: "blank" },
    { question: 7, value: null, status: "uncertain" },
  ],
  warnings: ["پاسخ شبیه‌سازی‌شده برای آزمون رابط"],
  };
}).listen({ hostname: "127.0.0.1", port: 43127 });
