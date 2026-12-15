import assert from "node:assert/strict";
import { test } from "node:test";

import { docText, serverText, whoText } from "../src/lib/serverText.ts";

test("fixed report sentences are translated, numbers kept", () => {
  assert.equal(serverText("You need RM1,234,000 in cash.", "ms"), "Anda memerlukan RM1,234,000 tunai.");
  assert.equal(serverText("Inverter size 923 kW is within your 923 kW limit.", "zh"), "逆变器 923 kW，在您的 923 kW 上限之内。");
  assert.equal(serverText("It gives the best long-term value of the options that work for you.", "ms"),
    "Ia memberi nilai jangka panjang terbaik antara pilihan yang sesuai untuk anda.");
});

test("installer match reasons are translated", () => {
  assert.equal(serverText("Johor office in Johor Bahru (your district)", "ms"), "Pejabat Johor di Johor Bahru (daerah anda)");
  assert.equal(serverText("1 named Johor factory job, 500 kWp", "zh"), "1 个有名可查的柔佛工厂项目，500 kWp");
  assert.equal(serverText("Takes 10-2,000 kWp systems", "ms"), "Menerima sistem 10-2,000 kWp");
});

test("English and unknown text stay as written", () => {
  assert.equal(serverText("You need RM5 in cash.", "en"), "You need RM5 in cash.");
  assert.equal(serverText("Site visit booked for Tuesday", "zh"), "Site visit booked for Tuesday");
  assert.equal(serverText(null, "ms"), "");
  assert.equal(whoText("Landlord", "zh"), "房东");
  assert.equal(docText("ssm", "Company registration (SSM)", "ms"), "Pendaftaran syarikat (SSM)");
});
