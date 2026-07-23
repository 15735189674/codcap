import React, { useMemo } from 'react';
import { diffStrings, DiffChange } from '../utils/diff';

interface DiffViewerProps {
  before: string;
  after: string;
  className?: string;
}

export const BeforeDiffViewer: React.FC<DiffViewerProps> = ({ before, after, className = "" }) => {
  const diffs = useMemo(() => diffStrings(before || "", after || ""), [before, after]);

  return (
    <div className={`whitespace-pre-wrap ${className}`}>
      {diffs.map((diff, index) => {
        if (diff.type === 'removed') {
          return (
            <span 
              key={index} 
              className="bg-red-500/15 text-red-700 line-through decoration-red-600/50 rounded-[3px] px-0.5 mx-[1px] font-medium"
            >
              {diff.value}
            </span>
          );
        }
        if (diff.type === 'equal') {
          return <span key={index}>{diff.value}</span>;
        }
        // 'added' is hidden on the 'Before' side
        return null;
      })}
    </div>
  );
};

export const AfterDiffViewer: React.FC<DiffViewerProps> = ({ before, after, className = "" }) => {
  const diffs = useMemo(() => diffStrings(before || "", after || ""), [before, after]);

  return (
    <div className={`whitespace-pre-wrap ${className}`}>
      {diffs.map((diff, index) => {
        if (diff.type === 'added') {
          return (
            <span 
              key={index} 
              className="bg-emerald-500/15 text-emerald-700 font-semibold rounded-[3px] px-0.5 mx-[1px] border-b border-emerald-500/35"
            >
              {diff.value}
            </span>
          );
        }
        if (diff.type === 'equal') {
          return <span key={index}>{diff.value}</span>;
        }
        // 'removed' is hidden on the 'After' side
        return null;
      })}
    </div>
  );
};
