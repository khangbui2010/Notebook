import React from 'react';
import type {NotebookLayoutMode} from '../../types/notebook';

interface PageViewportProps {
  layoutMode: NotebookLayoutMode;
  children: React.ReactNode;
}

export const PageViewport: React.FC<PageViewportProps> = ({layoutMode, children}) => {
  return (
    <div className="flex-1 overflow-auto px-4 py-6 sm:px-6 sm:py-8">
      <div
        className={
          layoutMode === 'spread'
            ? 'notebook-spread mx-auto flex w-fit min-w-0 items-start justify-center'
            : 'mx-auto flex w-fit min-w-0 items-start justify-center'
        }
      >
        {children}
      </div>
    </div>
  );
};
