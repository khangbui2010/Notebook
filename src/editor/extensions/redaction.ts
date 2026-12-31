import {Mark, mergeAttributes} from '@tiptap/core';

export interface RedactionOptions {
  HTMLAttributes: Record<string, string>;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    redaction: {
      setRedaction: (id?: string) => ReturnType;
      unsetRedaction: () => ReturnType;
      toggleRedaction: () => ReturnType;
    };
  }
}

function createRedactionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `r-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * "Băng che" mark for active recall / hiding text.
 * Clicking a covered span toggles reveal state externally (via CSS) so peeking
 * never dirties document JSON or triggers unnecessary undo/save states.
 */
export const Redaction = Mark.create<RedactionOptions>({
  name: 'redaction',

  inclusive: false,
  excludes: '',

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) =>
          element.getAttribute('data-redaction-id') || createRedactionId(),
        renderHTML: (attributes) => {
          const id = attributes.id || createRedactionId();
          return {'data-redaction-id': id};
        },
      },
    };
  },

  parseHTML() {
    return [
      {tag: 'span[data-redaction-id]'},
      {tag: 'span[data-redaction]'},
    ];
  },

  renderHTML({HTMLAttributes}) {
    return [
      'span',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        class: 'ntb-redaction',
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setRedaction:
        (id?: string) =>
        ({commands}) =>
          commands.setMark(this.name, {id: id ?? createRedactionId()}),
      unsetRedaction:
        () =>
        ({commands}) =>
          commands.unsetMark(this.name),
      toggleRedaction:
        () =>
        ({commands, editor}) => {
          if (editor.isActive(this.name)) {
            return commands.unsetMark(this.name);
          }
          return commands.setMark(this.name, {id: createRedactionId()});
        },
    };
  },
});
