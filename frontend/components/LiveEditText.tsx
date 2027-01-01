'use client';

import type { CSSProperties, MouseEvent } from 'react';
import { useContent } from '@/components/ContentContext';

type EditableTag = 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'div';

interface LiveEditTextProps {
  as?: EditableTag;
  path: string;
  value: string;
  className?: string;
  style?: CSSProperties;
}

export function LiveEditText({
  as = 'span',
  path,
  value,
  className,
  style,
}: LiveEditTextProps) {
  const { previewEditMode, notifyInlineEdit } = useContent();
  const Tag = as;

  if (!previewEditMode) {
    return (
      <Tag className={className} style={style}>
        {value}
      </Tag>
    );
  }

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    // Allow clicking directly to place caret inside editable text without triggering parent links.
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <Tag
      className={`${className ? `${className} ` : ''}cms-inline-editable`}
      style={style}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      title="Click to edit text"
      onClick={handleClick}
      onBlur={(event) => {
        const nextVal = (event.currentTarget.textContent ?? '').replace(/\u00a0/g, ' ');
        if (nextVal !== value) {
          notifyInlineEdit(path, nextVal);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && as !== 'p' && as !== 'div') {
          event.preventDefault();
          (event.currentTarget as HTMLElement).blur();
        }
      }}
    >
      {value}
    </Tag>
  );
}
