'use client';

import { useContent } from '@/components/ContentContext';
import { LiveEditText } from '@/components/LiveEditText';

export function BoardView() {
  const { content } = useContent();
  const { boardPage, editorialBoard } = content;

  return (
    <section
      className="section"
      data-cms-section="board"
      data-cms-label="Editorial Board"
    >
      <div className="container">
        <div className="section-header">
          <LiveEditText
            as="span"
            path="boardPage.eyebrow"
            value={boardPage.eyebrow}
            className="section-eyebrow"
          />
          <LiveEditText
            as="h2"
            path="boardPage.heading"
            value={boardPage.heading}
            className="section-title"
          />
          <LiveEditText
            as="p"
            path="boardPage.lead"
            value={boardPage.lead}
            className="section-lead"
          />
        </div>

        <div className="board-grid">
          {editorialBoard.map((member, idx) => (
            <article key={member.id} className="board-card">
              <LiveEditText
                as="div"
                path={`editorialBoard.${idx}.initials`}
                value={member.initials}
                className="board-card__avatar"
              />
              <div>
                <LiveEditText
                  as="p"
                  path={`editorialBoard.${idx}.role`}
                  value={member.role}
                  className="board-card__role"
                />
                <LiveEditText
                  as="h3"
                  path={`editorialBoard.${idx}.name`}
                  value={member.name}
                  className="board-card__name"
                />
                <LiveEditText
                  as="p"
                  path={`editorialBoard.${idx}.department`}
                  value={member.department}
                  className="board-card__detail"
                />
                <LiveEditText
                  as="p"
                  path={`editorialBoard.${idx}.institution`}
                  value={member.institution}
                  className="board-card__detail"
                />
              </div>
            </article>
          ))}
        </div>

        {boardPage.disclaimer && (
          <LiveEditText
            as="p"
            path="boardPage.disclaimer"
            value={boardPage.disclaimer}
            className="placeholder-note"
          />
        )}
      </div>
    </section>
  );
}
