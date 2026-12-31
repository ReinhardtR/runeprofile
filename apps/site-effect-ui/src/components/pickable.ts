/**
 * An item for an `Autocomplete`, which says nothing when the picked label is
 * already in the input. Nobody can type a line break there, so these always
 * differ.
 */
export const pickable = (name: string) => ({ value: name, label: `${name}\n` });

export const pickedName = (label: string) => label.trimEnd();
