import React from 'react';

export interface NotebookCodePrefsContextValue {
  wordWrapOverride?: boolean;
  autocompleteOverride?: boolean;
  scopedToNotebook?: boolean;
  onChangeWordWrap?: (next: boolean) => void;
  onChangeAutocomplete?: (next: boolean) => void;
}

export const NotebookCodePrefsContext = React.createContext<NotebookCodePrefsContextValue>({});
