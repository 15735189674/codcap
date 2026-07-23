export const getMetricRangeAndGrade = (
  val: number | null | undefined,
  minVal: number,
  maxVal: number,
  isInverse = false,
  isPercentSign = true,
  posLabel?: string
) => {
  if (val === null || val === undefined || isNaN(val)) {
    return {
      rangeStr: '--',
      low: 0,
      high: 0,
      suffix: '',
      grade: '--'
    };
  }
  const width = maxVal - minVal;
  const halfRange = width * 0.05;
  let low = val - halfRange;
  let high = val + halfRange;

  // Clamping to interval boundaries
  low = Math.max(minVal, Math.min(maxVal, low));
  high = Math.max(minVal, Math.min(maxVal, high));

  let progress = (val - minVal) / (width || 1);
  if (isInverse) {
    progress = 1.0 - progress;
  }

  let level = "B级";
  if (progress >= 0.85) level = "S级";
  else if (progress >= 0.70) level = "A级";
  else if (progress >= 0.55) level = "B级";
  else if (progress >= 0.40) level = "C级";
  else level = "D级";

  const suffix = isPercentSign ? "%" : "";
  const lowStr = low.toFixed(2) + suffix;
  const highStr = high.toFixed(2) + suffix;

  let grade = `${level}｜${posLabel || "--"}`;
  if (!posLabel) {
    let metricName = "overallComp";
    if (minVal === 10.0 && maxVal === 80.0 && isInverse) metricName = "jump2s";
    else if (minVal === 20.0 && maxVal === 90.0) metricName = "comp5s";
    else if (minVal === 10.0 && maxVal === 70.0) metricName = "playPct";
    else if (minVal === 0.3 && maxVal === 8.0) metricName = "like";
    else if (minVal === 0.01 && maxVal === 3.0) metricName = "comment";
    else if (minVal === 0.2 && maxVal === 12.0) metricName = "bookmark";
    else if (minVal === 0.1 && maxVal === 10.0) metricName = "revisit";
    else if (minVal === 0.05 && maxVal === 3.0) metricName = "transfer";
    else if (minVal === 0.001 && maxVal === 1.0) metricName = "disinterest";

    console.warn("[POS MISSING] " + metricName);
  }

  return {
    rangeStr: `${lowStr}-${highStr}`,
    low: parseFloat(low.toFixed(2)),
    high: parseFloat(high.toFixed(2)),
    suffix,
    grade
  };
};
