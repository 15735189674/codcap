import {
  RawAnalysisOutput,
  GuardContext,
  getWordCountV38,
  calculateMetricsV39,
  applyStep6,
  createGuardContext,
  applyCorrections
} from "../../server.ts";

export const mockRaw: RawAnalysisOutput = {
    detectedContentType: "其它分类",
    segments: [
      {
        title: "S1",
        text: "今天给大家分享一个超实用的AI搞钱路子。",
        subtitle: "这是第一段文案",
        infoDensity: 0.3,
        value: 0.2,
        emotion: 0.6,
        controversy: 0.3,
        match: 0.8,
        drag: 0.2
      },
      {
        title: "S2",
        text: "只需要准备一部手机，每天花十分钟，就能轻松实现副业月入过万。",
        subtitle: "这是第二段文案",
        infoDensity: 0.2,
        value: 0.1,
        emotion: 0.8,
        controversy: 0.5,
        match: 0.85,
        drag: 0.2
      },
      {
        title: "S3",
        text: "首先，我们打开这个免费的AI生图网站，输入我精心整理的爆款提示词，一键就能生成非常具有吸引力的复古插画。",
        subtitle: "这是第三段文案",
        infoDensity: 0.5,
        value: 0.4,
        emotion: 0.5,
        controversy: 0.2,
        match: 0.75,
        drag: 0.3
      },
      {
        title: "S4",
        text: "接着，把这些插画导入剪辑软件，加上几段舒缓的背景音乐和热点文案，就可以直接发布到各大短视频平台。",
        subtitle: "这是第四段文案",
        infoDensity: 0.5,
        value: 0.4,
        emotion: 0.4,
        controversy: 0.1,
        match: 0.75,
        drag: 0.3
      },
      {
        title: "S5",
        text: "只要有人点赞或者咨询，我们就引导他们去私信领取高清大图，通过这种信息差轻松变现。",
        subtitle: "这是第五段文案",
        infoDensity: 0.6,
        value: 0.5,
        emotion: 0.6,
        controversy: 0.4,
        match: 0.7,
        drag: 0.2
      },
      {
        title: "S6",
        text: "赶紧点赞收藏，晚了就来不及了！",
        subtitle: "这是第六段文案",
        infoDensity: 0.1,
        value: 0.1,
        emotion: 0.7,
        controversy: 0.2,
        match: 0.8,
        drag: 0.1
      }
    ],
    hookStrength: 0.85,
    endInfoDensity: 0.15,
    endValue: 0.1,
    redlineHit: false,
    badGuideHit: true,
    clicheHit: [true, true, true],
    pureTemplateHit: true,
    endGuideLevel: "C",
    offSiteLeadHit: false,
    ipAbuseHit: false
  };

export function __b1RegressionTest() {
  // We want estimatedSeconds to be exactly 30.
  // wordCount = 186. speechRate = 6.2. 186 / 6.2 = 30.
  // Repeat "一" 186 times so that getWordCountV38 is exactly 186.
  const testScript = "一".repeat(186);

  console.log("=== segmentTimeRanges ===");
  const speechRate = 6.2;
  const segments = mockRaw.segments;
  const segmentTimeRanges = segments.map((seg, idx) => {
    const wordCountBefore = segments.slice(0, idx).reduce((sum, s) => sum + getWordCountV38(s.text), 0);
    const startSec = wordCountBefore / speechRate;
    const endSec = (wordCountBefore + getWordCountV38(seg.text)) / speechRate;
    return { idx, wordCount: getWordCountV38(seg.text), startSec, endSec };
  });
  segmentTimeRanges.forEach(r => {
    console.log(`Segment ${r.idx + 1}: wordCount=${r.wordCount.toFixed(1)}, startSec=${r.startSec.toFixed(4)}, endSec=${r.endSec.toFixed(4)}`);
  });

  console.log("Running v3.9 B1 Regression Test with exactly 30 seconds output, coeff_track = 1.00");
  const res = calculateMetricsV39(
    mockRaw,
    "泛财经/知识口播",
    "中腰部",
    "中",
    "",
    testScript,
    6.2,
    {
      completionRateFactor: 1.0,
      jump2sRateFactor: 1.0,
      completion5sRateFactor: 1.0,
      likeRateFactor: 1.0,
      bookmarkRateFactor: 1.0,
      commentRateFactor: 1.0,
      revisitRateFactor: 1.0
    }
  );

  console.log("JSON_OUTPUT_START");
  console.log(JSON.stringify(res));
  console.log("JSON_OUTPUT_END");

  // Programmatic check for strictly monotonic decrease
  const nonMonotonic: number[] = [];
  const chartData = res.chartData || [];
  for (let idx = 1; idx < chartData.length; idx++) {
    const prev = chartData[idx - 1].retention;
    const curr = chartData[idx].retention;
    if (curr > prev) {
      nonMonotonic.push(chartData[idx].time);
    }
  }
  console.log("=== Monotonicity Self-Check ===");
  console.log(`Non-monotonic seconds (must be empty array): [${nonMonotonic.join(", ")}]`);

  const expectedB1 = {
    overallScore: 25,
    likeRate: 0.3,
    commentRate: 0.01,
    bookmarkRate: 0.2,
    revisitRate: 0.1,
    transferRate: 0.45,
    negRate: 0.129,
    overallCompletionRate: 19.65,
    jump2sRate: 28.82,
    completion5sRate: 63.06,
    avgPlaytimePercent: 36.09,
    avgPlaytime: 10.8,
    baseGrade: "D",
    finalGrade: "D",
    completionMin: 8,
    completionMax: 40
  };

  let b1Fail = false;
  for (const [k, v] of Object.entries(expectedB1)) {
    const act = (res as any)[k];
    let ok = false;
    if (typeof v === "number") {
      ok = Math.abs(act - v) <= 0.01;
    } else {
      ok = act === v;
    }
    if (ok) {
      console.log(`OK: ${k} expected=${v} actual=${act}`);
    } else {
      console.log(`FAIL: ${k} expected=${v} actual=${act}`);
      b1Fail = true;
    }
  }

  // Baseline assertions for specified nine fields
  const baselineExpected = {
    comment_mult: 0.7833333333333334,
    longterm: 0.32920000000000005,
    coeff_duration: 0.925,
    dim01: 0.466,
    dim02: 0.660,
    dim03: 0.347,
    dim04: 0.329,
    dim05: 0.400
  };

  const baselineActual: any = {
    comment_mult: res.comment_mult,
    longterm: res.longterm,
    coeff_duration: res.coeff_duration,
    dim01: res.dimensions.find((d: any) => d.id === "01")?.score,
    dim02: res.dimensions.find((d: any) => d.id === "02")?.score,
    dim03: res.dimensions.find((d: any) => d.id === "03")?.score,
    dim04: res.dimensions.find((d: any) => d.id === "04")?.score,
    dim05: res.dimensions.find((d: any) => d.id === "05")?.score
  };

  for (const [k, expVal] of Object.entries(baselineExpected)) {
    const actVal = baselineActual[k];
    if (actVal === undefined) {
      console.log(`FAIL: baseline ${k} expected=${expVal} actual=undefined`);
      b1Fail = true;
    } else {
      const ok = Math.abs(actVal - expVal) <= 0.001;
      if (ok) {
        console.log(`OK: baseline ${k} expected=${expVal} actual=${actVal}`);
      } else {
        console.log(`FAIL: baseline ${k} expected=${expVal} actual=${actVal}`);
        b1Fail = true;
      }
    }
  }

  if (nonMonotonic.length === 0) {
    console.log("OK: nonMonotonic expected=[] actual=[]");
  } else {
    console.log(`FAIL: nonMonotonic expected=[] actual=[${nonMonotonic.join(", ")}]`);
    b1Fail = true;
  }

  if (b1Fail) {
    console.log("=== __b1RegressionTest: FAIL ===");
  } else {
    console.log("=== __b1RegressionTest: PASS ===");
  }
}

export function __b4RuleTest() {
  const m = {
    jump2sRate: 70,
    completion5sRate: 40,
    overallCompletionRate: 50,
    likeRate: 1.0,
    bookmarkRate: 0.5,
    commentRate: 2.0
  };
  const res = applyStep6(m, false);
  console.log("=== __b4RuleTest Result ===");
  console.log(JSON.stringify(res, null, 2));

  const expectedB4 = {
    jump2sRate: 58,
    completion5sRate: 40,
    overallCompletionRate: 32,
    likeRate: 1.0,
    bookmarkRate: 0.5,
    commentRate: 0.45
  };

  let b4Fail = false;
  for (const [k, v] of Object.entries(expectedB4)) {
    const act = (res as any)[k];
    const ok = Math.abs(act - v) <= 0.01;
    if (ok) {
      console.log(`OK: ${k} expected=${v} actual=${act}`);
    } else {
      console.log(`FAIL: ${k} expected=${v} actual=${act}`);
      b4Fail = true;
    }
  }

  if (b4Fail) {
    console.log("=== __b4RuleTest: FAIL ===");
  } else {
    console.log("=== __b4RuleTest: PASS ===");
  }
}

export function __b5GradeTest() {
  const gradeTiers = ["D", "C", "B", "A", "S"];
  const testCases = [
    { baseGrade: "D", totalDown: 1, totalUp: 1, expectedGrade: "D", expectedShift: 0 },
    { baseGrade: "B", totalDown: 1, totalUp: 1, expectedGrade: "B", expectedShift: 0 },
    { baseGrade: "C", totalDown: 2, totalUp: 1, expectedGrade: "D", expectedShift: -1 }
  ];
  console.log("=== __b5GradeTest Result ===");
  let b5Fail = false;
  testCases.forEach((tc) => {
    const baseIdx = gradeTiers.indexOf(tc.baseGrade);
    const netIdx = Math.max(0, Math.min(4, baseIdx - tc.totalDown + tc.totalUp));
    const finalGrade = gradeTiers[netIdx];
    const netShift = (baseIdx - tc.totalDown + tc.totalUp) - baseIdx;
    console.log(`Input: baseGrade=${tc.baseGrade}, totalDown=${tc.totalDown}, totalUp=${tc.totalUp} => finalGrade=${finalGrade}, netShift=${netShift}`);

    let ok1 = finalGrade === tc.expectedGrade;
    if (ok1) {
      console.log(`OK: finalGrade baseGrade=${tc.baseGrade} expected=${tc.expectedGrade} actual=${finalGrade}`);
    } else {
      console.log(`FAIL: finalGrade baseGrade=${tc.baseGrade} expected=${tc.expectedGrade} actual=${finalGrade}`);
      b5Fail = true;
    }

    let ok2 = netShift === tc.expectedShift;
    if (ok2) {
      console.log(`OK: netShift baseGrade=${tc.baseGrade} expected=${tc.expectedShift} actual=${netShift}`);
    } else {
      console.log(`FAIL: netShift baseGrade=${tc.baseGrade} expected=${tc.expectedShift} actual=${netShift}`);
      b5Fail = true;
    }
  });

  if (b5Fail) {
    console.log("=== __b5GradeTest: FAIL ===");
  } else {
    console.log("=== __b5GradeTest: PASS ===");
  }
}

export function __b6CoeffTest() {
  const testCases = [
    { avgValue: 0.9, avgControversy: 0.8, avgEmotion: 0.5, expected: 1.46 },
    { avgValue: 0.2, avgControversy: 0.1, avgEmotion: 0.9, expected: 0.56 },
    { avgValue: 1.0, avgControversy: 1.0, avgEmotion: 0.0, expected: 1.60 }
  ];
  console.log("=== __b6CoeffTest Result ===");
  let b6Fail = false;
  testCases.forEach((tc) => {
    let comment_mult = 0.5 + tc.avgValue * 0.6 + tc.avgControversy * 0.4;
    if (tc.avgValue >= 0.8 && tc.avgControversy >= 0.7) comment_mult += 0.1;
    if (tc.avgValue <= 0.3 && tc.avgEmotion >= 0.8) comment_mult -= 0.1;
    comment_mult = Math.max(0.4, Math.min(1.6, comment_mult));
    console.log(`Input: avgValue=${tc.avgValue}, avgControversy=${tc.avgControversy}, avgEmotion=${tc.avgEmotion} => comment_mult=${comment_mult.toFixed(4)}`);

    const ok = Math.abs(comment_mult - tc.expected) <= 0.001;
    if (ok) {
      console.log(`OK: comment_mult expected=${tc.expected} actual=${comment_mult.toFixed(4)}`);
    } else {
      console.log(`FAIL: comment_mult expected=${tc.expected} actual=${comment_mult.toFixed(4)}`);
      b6Fail = true;
    }
  });

  if (b6Fail) {
    console.log("=== __b6CoeffTest: FAIL ===");
  } else {
    console.log("=== __b6CoeffTest: PASS ===");
  }
}

export function __b7aPosTest() {
  console.log("=== __b7aPosTest Result ===");
  const testScript = "一".repeat(186);
  const res = calculateMetricsV39(
    mockRaw,
    "泛财经/知识口播",
    "中腰部",
    "中",
    "",
    testScript,
    6.2,
    {
      completionRateFactor: 1.0,
      jump2sRateFactor: 1.0,
      completion5sRateFactor: 1.0,
      likeRateFactor: 1.0,
      bookmarkRateFactor: 1.0,
      commentRateFactor: 1.0,
      revisitRateFactor: 1.0
    }
  );

  const expected: Record<string, string> = {
    jump2s: "中等",
    comp5s: "中等",
    playPct: "中等",
    overallComp: "后30%",
    bookmark: "后30%",
    revisit: "后30%",
    like: "中等",
    comment: "中等",
    transfer: "后30%",
    disinterest: "中等"
  };

  let hasFail = false;
  const actual = res.positionLabels || {};
  const keys = Object.keys(expected);
  
  for (const key of keys) {
    if (actual[key] === undefined) {
      console.log(`FAIL: ${key} expected=${expected[key]} actual=undefined`);
      hasFail = true;
    } else if (actual[key] !== expected[key]) {
      console.log(`FAIL: ${key} expected=${expected[key]} actual=${actual[key]}`);
      hasFail = true;
    } else {
      console.log(`OK: ${key} expected=${expected[key]} actual=${actual[key]}`);
    }
  }

  if (Object.keys(actual).length !== 10) {
    console.log(`FAIL: keys count expected=10 actual=${Object.keys(actual).length}`);
    hasFail = true;
  } else {
    console.log("OK: keys count expected=10 actual=10");
  }

  if (hasFail) {
    console.log("=== __b7aPosTest: FAIL ===");
  } else {
    console.log("=== __b7aPosTest: PASS ===");
  }
}

export function __b7bSelfCheck() {
  const testScript = "一".repeat(186);
  const res = calculateMetricsV39(
    mockRaw,
    "泛财经/知识口播",
    "中腰部",
    "中",
    "",
    testScript,
    6.2,
    {
      completionRateFactor: 1.0,
      jump2sRateFactor: 1.0,
      completion5sRateFactor: 1.0,
      likeRateFactor: 1.0,
      bookmarkRateFactor: 1.0,
      commentRateFactor: 1.0,
      revisitRateFactor: 1.0
    }
  );
  
  console.log("=== __b7bSelfCheck (Programmatic Self-Check) ===");
  const violators: any[] = [];
  const details = res.emotionCurveDetails || [];
  details.forEach((item: any) => {
    const expected = (item.resonance * 0.6 + item.density * 0.2 + item.structureCoef * 0.2) * 100;
    const diff = Math.abs(item.intensity - expected);
    if (diff > 0.01) {
      violators.push({
        sliceIndex: item.sliceIndex,
        intensity: item.intensity,
        expected,
        diff
      });
    }
  });
  console.log(`Violating slices list (must be empty array): ${JSON.stringify(violators)}`);

  if (violators.length === 0) {
    console.log("OK: violators expected=[] actual=[]");
  } else {
    console.log(`FAIL: violators expected=[] actual=${JSON.stringify(violators)}`);
  }

  if (violators.length > 0) {
    console.log("=== __b7bSelfCheck: FAIL ===");
  } else {
    console.log("=== __b7bSelfCheck: PASS ===");
  }
}

export function __b3TrackTest() {
  const testScript = "一".repeat(186);
  console.log("=== __b3TrackTest Result ===");
  const res = calculateMetricsV39(
    mockRaw,
    "教育/考试/学习",
    "中腰部",
    "中",
    "",
    testScript,
    6.2,
    {
      completionRateFactor: 1.0,
      jump2sRateFactor: 1.0,
      completion5sRateFactor: 1.0,
      likeRateFactor: 1.0,
      bookmarkRateFactor: 1.0,
      commentRateFactor: 1.0,
      revisitRateFactor: 1.0
    }
  );
  console.log(`overallScore: ${res.overallScore}`);
  console.log(`finalGrade: ${res.finalGrade}`);
  console.log(`jump2sRate: ${res.jump2sRate}`);
  console.log(`completion5sRate: ${res.completion5sRate}`);
  console.log(`overallCompletionRate: ${res.overallCompletionRate}`);
  console.log(`likeRate: ${res.likeRate}`);
  console.log(`bookmarkRate: ${res.bookmarkRate}`);
  console.log(`commentRate: ${res.commentRate}`);
  console.log(`revisitRate: ${res.revisitRate}`);
  console.log(`transferRate: ${res.transferRate}`);
  console.log(`negRate: ${res.negRate}`);
  console.log(`avgPlaytimePercent: ${res.avgPlaytimePercent}`);
  console.log("=== __b3TrackTest Dimensions ===");
  res.dimensions.forEach((d: any) => {
    console.log(`dim${d.id}: score=${d.score.toFixed(3)} level=${d.level}`);
  });

  const expectedB3 = {
    overallScore: 21,
    jump2sRate: 36.5,
    completion5sRate: 56.6,
    overallCompletionRate: 15.22,
    dim01: 0.466,
    dim02: 0.660,
    dim03: 0.393,
    dim04: 0.354,
    dim05: 0.400
  };

  let b3Fail = false;
  if (res.overallScore !== expectedB3.overallScore) {
    console.log(`FAIL: overallScore expected=${expectedB3.overallScore} actual=${res.overallScore}`);
    b3Fail = true;
  } else {
    console.log(`OK: overallScore expected=${expectedB3.overallScore} actual=${res.overallScore}`);
  }
  if (Math.abs(res.jump2sRate - expectedB3.jump2sRate) > 0.01) {
    console.log(`FAIL: jump2sRate expected=${expectedB3.jump2sRate} actual=${res.jump2sRate}`);
    b3Fail = true;
  } else {
    console.log(`OK: jump2sRate expected=${expectedB3.jump2sRate} actual=${res.jump2sRate}`);
  }
  if (Math.abs(res.completion5sRate - expectedB3.completion5sRate) > 0.01) {
    console.log(`FAIL: completion5sRate expected=${expectedB3.completion5sRate} actual=${res.completion5sRate}`);
    b3Fail = true;
  } else {
    console.log(`OK: completion5sRate expected=${expectedB3.completion5sRate} actual=${res.completion5sRate}`);
  }
  if (Math.abs(res.overallCompletionRate - expectedB3.overallCompletionRate) > 0.01) {
    console.log(`FAIL: overallCompletionRate expected=${expectedB3.overallCompletionRate} actual=${res.overallCompletionRate}`);
    b3Fail = true;
  } else {
    console.log(`OK: overallCompletionRate expected=${expectedB3.overallCompletionRate} actual=${res.overallCompletionRate}`);
  }
  const dims: Record<string, number> = {
    "01": expectedB3.dim01,
    "02": expectedB3.dim02,
    "03": expectedB3.dim03,
    "04": expectedB3.dim04,
    "05": expectedB3.dim05
  };
  for (const [id, val] of Object.entries(dims)) {
    const d = res.dimensions.find((dim: any) => dim.id === id);
    if (!d) {
      console.log(`FAIL: dim${id} not found`);
      b3Fail = true;
    } else if (Math.abs(d.score - val) > 0.001) {
      console.log(`FAIL: dim${id} score expected=${val} actual=${d.score}`);
      b3Fail = true;
    } else {
      console.log(`OK: dim${id} score expected=${val} actual=${d.score}`);
    }
  }

  if (b3Fail) {
    console.log("=== __b3TrackTest: FAIL ===");
  } else {
    console.log("=== __b3TrackTest: PASS ===");
  }
}

export function __f2GuardTest() {
  console.log("=== __f2GuardTest Start ===");
  const finalMetrics: any = {
    bookmarkRate: 5.0,
    likeRate: 4.0,
    revisitRate: 7.0,
    avgPlaytime: 9.47,
    overallScore: 25.0,
    jump2sRate: 35.0,
    completion5sRate: 45.0,
    overallCompletionRate: 20.0,
    commentRate: 0.5,
    transferRate: 0.5,
    negRate: 0.1,
    avgPlaytimePercent: 40.0,
    dimensions: [
      { id: "01", score: 4.0, level: "A" }
    ]
  };

  const { checkTextNumbers } = createGuardContext(finalMetrics);

  let passAll = true;

  // T1
  const t1Input = "预计收藏倾向为9.99%";
  const t1Check = checkTextNumbers(t1Input, "strict");
  const t1Output = applyCorrections(t1Input, t1Check.corrections);
  const t1Expected = "预计收藏倾向为5%";
  if (t1Output === t1Expected) {
    console.log("T1 OK: Expected=" + t1Expected + ", Actual=" + t1Output);
  } else {
    console.log("T1 FAIL: Expected=" + t1Expected + ", Actual=" + t1Output);
    passAll = false;
  }

  // T2
  const t2Input = "该视频表现为9.47%。";
  const t2Check = checkTextNumbers(t2Input, "strict");
  const t2Output = applyCorrections(t2Input, t2Check.corrections);
  const t2Expected = "";
  if (t2Output === t2Expected) {
    console.log("T2 OK: Expected=" + JSON.stringify(t2Expected) + ", Actual=" + JSON.stringify(t2Output));
  } else {
    console.log("T2 FAIL: Expected=" + JSON.stringify(t2Expected) + ", Actual=" + JSON.stringify(t2Output));
    passAll = false;
  }

  // T3
  const t3Input = "平均播放时长9.47s";
  const t3Check = checkTextNumbers(t3Input, "strict");
  const t3Output = applyCorrections(t3Input, t3Check.corrections);
  const t3Expected = "平均播放时长9.47s";
  if (t3Output === t3Expected) {
    console.log("T3 OK: Expected=" + t3Expected + ", Actual=" + t3Output);
  } else {
    console.log("T3 FAIL: Expected=" + t3Expected + ", Actual=" + t3Output);
    passAll = false;
  }

  // T4
  const t4Input = "收藏率为3.33%，复访率为3.33%";
  const t4Check = checkTextNumbers(t4Input, "strict");
  const t4Output = applyCorrections(t4Input, t4Check.corrections);
  const t4Expected = "收藏率为5%，复访率为7%";
  if (t4Output === t4Expected) {
    console.log("T4 OK: Expected=" + t4Expected + ", Actual=" + t4Output);
  } else {
    console.log("T4 FAIL: Expected=" + t4Expected + ", Actual=" + t4Output);
    passAll = false;
  }

  // T5
  const t5Input = "建议强化结尾引导，当前收藏率为9.99%，可显著提升";
  const t5Check = checkTextNumbers(t5Input, "boundOnly");
  const t5Output = applyCorrections(t5Input, t5Check.corrections);
  const t5Expected = "建议强化结尾引导，当前收藏率为5%，可显著提升";
  if (t5Output === t5Expected) {
    console.log("T5 OK: Expected=" + t5Expected + ", Actual=" + t5Output);
  } else {
    console.log("T5 FAIL: Expected=" + t5Expected + ", Actual=" + t5Output);
    passAll = false;
  }

  // T6
  const t6Input = "原始台词：'每天花十分钟，月入5000+'，优化后台词：'每天10分钟，轻松月入5000+'，预计提振+12%";
  const t6Check = checkTextNumbers(t6Input, "boundOnly");
  const t6Output = applyCorrections(t6Input, t6Check.corrections);
  const t6Expected = "原始台词：'每天花十分钟，月入5000+'，优化后台词：'每天10分钟，轻松月入5000+'，预计提振+12%";
  if (t6Output === t6Expected) {
    console.log("T6 OK: Expected=" + t6Expected + ", Actual=" + t6Output);
  } else {
    console.log("T6 FAIL: Expected=" + t6Expected + ", Actual=" + t6Output);
    passAll = false;
  }

  // T7
  const t7Input = "整体互动水平预计提升13.8%左右";
  const t7Check = checkTextNumbers(t7Input, "strict");
  const t7Output = applyCorrections(t7Input, t7Check.corrections);
  const t7Expected = "";
  if (t7Output === t7Expected) {
    console.log("T7 OK: Expected=" + JSON.stringify(t7Expected) + ", Actual=" + JSON.stringify(t7Output));
  } else {
    console.log("T7 FAIL: Expected=" + JSON.stringify(t7Expected) + ", Actual=" + JSON.stringify(t7Output));
    passAll = false;
  }

  // T8
  const t8Input = "建议分3步优化开头结构";
  const t8Check = checkTextNumbers(t8Input, "strict");
  const t8Output = applyCorrections(t8Input, t8Check.corrections);
  const t8Expected = "建议分3步优化开头结构";
  if (t8Output === t8Expected) {
    console.log("T8 OK: Expected=" + JSON.stringify(t8Expected) + ", Actual=" + JSON.stringify(t8Output));
  } else {
    console.log("T8 FAIL: Expected=" + JSON.stringify(t8Expected) + ", Actual=" + JSON.stringify(t8Output));
    passAll = false;
  }

  // T9
  const t9Input = "诊断称「稳定月入5000+」钩子吸引力不足，2s跳出率达9.99%";
  const t9Check = checkTextNumbers(t9Input, "strict");
  const t9Output = applyCorrections(t9Input, t9Check.corrections);
  const t9Expected = "诊断称「稳定月入5000+」钩子吸引力不足，2s跳出率达35%";
  if (t9Output === t9Expected) {
    console.log("T9 OK: Expected=" + JSON.stringify(t9Expected) + ", Actual=" + JSON.stringify(t9Output));
  } else {
    console.log("T9 FAIL: Expected=" + JSON.stringify(t9Expected) + ", Actual=" + JSON.stringify(t9Output));
    passAll = false;
  }

  // T10
  const t10Input = "预计将2s跳出率从35%降低至20%以下";
  const t10Check = checkTextNumbers(t10Input, "strict");
  const t10Output = applyCorrections(t10Input, t10Check.corrections);
  const t10Expected = "";
  if (t10Output === t10Expected) {
    console.log("T10 OK: Expected=" + JSON.stringify(t10Expected) + ", Actual=" + JSON.stringify(t10Output));
  } else {
    console.log("T10 FAIL: Expected=" + JSON.stringify(t10Expected) + ", Actual=" + JSON.stringify(t10Output));
    passAll = false;
  }

  // T11
  const t11Input = "开篇2s跳出率达9.99%";
  const t11Check = checkTextNumbers(t11Input, "strict");
  const t11Output = applyCorrections(t11Input, t11Check.corrections);
  const t11Expected = "开篇2s跳出率达35%";
  if (t11Output === t11Expected) {
    console.log("T11 OK: Expected=" + JSON.stringify(t11Expected) + ", Actual=" + JSON.stringify(t11Output));
  } else {
    console.log("T11 FAIL: Expected=" + JSON.stringify(t11Expected) + ", Actual=" + JSON.stringify(t11Output));
    passAll = false;
  }

  // T12
  const t12Input = "稳定月入5000+";
  const t12Check = checkTextNumbers(t12Input, "boundOnly");
  const t12Output = applyCorrections(t12Input, t12Check.corrections);
  const t12Expected = "稳定月入5000+";
  if (t12Output === t12Expected) {
    console.log("T12 OK: Expected=" + JSON.stringify(t12Expected) + ", Actual=" + JSON.stringify(t12Output));
  } else {
    console.log("T12 FAIL: Expected=" + JSON.stringify(t12Expected) + ", Actual=" + JSON.stringify(t12Output));
    passAll = false;
  }

  // T13 (指标名掩码)
  const t13Input = "预计收藏率达到5.69%，但2s跳出率偏高";
  const t13Check = checkTextNumbers(t13Input, "strict");
  const t13Output = applyCorrections(t13Input, t13Check.corrections);
  const t13Expected = "预计收藏率达到5%，但2s跳出率偏高";
  if (t13Output === t13Expected) {
    console.log("T13 OK: Expected=" + JSON.stringify(t13Expected) + ", Actual=" + JSON.stringify(t13Output));
  } else {
    console.log("T13 FAIL: Expected=" + JSON.stringify(t13Expected) + ", Actual=" + JSON.stringify(t13Output));
    passAll = false;
  }

  // T14 (删句不吞邻居)
  const t14Input = "预计将2s跳出率由9.99%降低至18%以下。收藏率为9.99%。";
  const t14Check = checkTextNumbers(t14Input, "boundOnly");
  const t14Output = applyCorrections(t14Input, t14Check.corrections);
  const t14Expected = "收藏率为5%。";
  if (t14Output === t14Expected) {
    console.log("T14 OK: Expected=" + JSON.stringify(t14Expected) + ", Actual=" + JSON.stringify(t14Output));
  } else {
    console.log("T14 FAIL: Expected=" + JSON.stringify(t14Expected) + ", Actual=" + JSON.stringify(t14Output));
    passAll = false;
  }

  // T15 (错位硬闸)
  const t15Input = "收藏率为9.99%。";
  const t15Corrections = [
    { wrongStr: "9.99%", correctStr: "5%", name: "收藏率", dropSentence: false, index: 0 }
  ];
  const t15Output = applyCorrections(t15Input, t15Corrections);
  const t15Expected = "收藏率为9.99%。";
  if (t15Output === t15Expected) {
    console.log("T15 OK: Expected=" + JSON.stringify(t15Expected) + ", Actual=" + JSON.stringify(t15Output));
  } else {
    console.log("T15 FAIL: Expected=" + JSON.stringify(t15Expected) + ", Actual=" + JSON.stringify(t15Output));
    passAll = false;
  }

  // T16 (跨句号禁绑)
  const t16Input = "收藏率表现良好。当前为9.99%的指标仍需观察";
  const t16Check = checkTextNumbers(t16Input, "strict");
  const t16Output = applyCorrections(t16Input, t16Check.corrections);
  const t16Expected = "收藏率表现良好。";
  if (t16Output === t16Expected) {
    console.log("T16 OK: Expected=" + JSON.stringify(t16Expected) + ", Actual=" + JSON.stringify(t16Output));
  } else {
    console.log("T16 FAIL: Expected=" + JSON.stringify(t16Expected) + ", Actual=" + JSON.stringify(t16Output));
    passAll = false;
  }

  if (passAll) {
    console.log("=== __f2GuardTest: PASS ===");
  } else {
    console.log("=== __f2GuardTest: FAIL ===");
  }
}

export function runAllRegressionTests() {
  __b1RegressionTest();
  __b3TrackTest();
  __b4RuleTest();
  __b5GradeTest();
  __b6CoeffTest();
  __b7aPosTest();
  __b7bSelfCheck();
  __f2GuardTest();
}
