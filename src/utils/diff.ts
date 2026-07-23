export interface DiffChange {
  type: 'added' | 'removed' | 'equal';
  value: string;
}

export function diffStrings(oldStr: string, newStr: string): DiffChange[] {
  const oldArr = Array.from(oldStr || "");
  const newArr = Array.from(newStr || "");
  
  const m = oldArr.length;
  const n = newArr.length;
  
  // If either string is empty, return a simple change
  if (m === 0 && n === 0) return [];
  if (m === 0) return [{ type: 'added', value: newStr }];
  if (n === 0) return [{ type: 'removed', value: oldStr }];
  
  // To prevent performance issues on huge texts, fallback to word-based diff if m * n is too large
  if (m * n > 2000000) {
    return wordBasedDiff(oldStr, newStr);
  }
  
  // Dynamic Programming table for Longest Common Subsequence (LCS)
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (oldArr[i - 1] === newArr[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  
  const changes: DiffChange[] = [];
  let i = m;
  let j = n;
  
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldArr[i - 1] === newArr[j - 1]) {
      changes.push({ type: 'equal', value: oldArr[i - 1] });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      changes.push({ type: 'added', value: newArr[j - 1] });
      j--;
    } else if (i > 0 && (j === 0 || dp[i - 1][j] >= dp[i][j - 1])) {
      changes.push({ type: 'removed', value: oldArr[i - 1] });
      i--;
    }
  }
  
  changes.reverse();
  
  // Merge adjacent changes of the same type for cleaner output
  const merged: DiffChange[] = [];
  for (const change of changes) {
    const last = merged[merged.length - 1];
    if (last && last.type === change.type) {
      last.value += change.value;
    } else {
      merged.push({ ...change });
    }
  }
  
  return merged;
}

function wordBasedDiff(oldStr: string, newStr: string): DiffChange[] {
  // Simple word-based/sentence-based chunking as fallback for huge scripts
  const oldArr = (oldStr || "").split(/([\s\n，。！？、；：”“（）【】,.!?:;()\-—]+)/).filter(Boolean);
  const newArr = (newStr || "").split(/([\s\n，。！？、；：”“（）【】,.!?:;()\-—]+)/).filter(Boolean);
  const m = oldArr.length;
  const n = newArr.length;
  
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (oldArr[i - 1] === newArr[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  
  const changes: DiffChange[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldArr[i - 1] === newArr[j - 1]) {
      changes.push({ type: 'equal', value: oldArr[i - 1] });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      changes.push({ type: 'added', value: newArr[j - 1] });
      j--;
    } else if (i > 0 && (j === 0 || dp[i - 1][j] >= dp[i][j - 1])) {
      changes.push({ type: 'removed', value: oldArr[i - 1] });
      i--;
    }
  }
  changes.reverse();
  const merged: DiffChange[] = [];
  for (const change of changes) {
    const last = merged[merged.length - 1];
    if (last && last.type === change.type) {
      last.value += change.value;
    } else {
      merged.push({ ...change });
    }
  }
  return merged;
}
