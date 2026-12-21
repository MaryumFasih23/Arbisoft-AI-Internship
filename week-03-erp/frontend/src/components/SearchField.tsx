import { useEffect, useRef, useState } from "react";
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from "../config";
import { TextField } from "./Fields";

/** Reports the term once typing pauses. Terms too short for the API count as no search. */
export function SearchField({
  label,
  onSearch,
}: {
  label: string;
  onSearch: (term: string | undefined) => void;
}) {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reported = useRef<string | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const handleChange = (value: string) => {
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const trimmed = value.trim();
      const term = trimmed.length >= MIN_SEARCH_LENGTH ? trimmed : undefined;
      if (term === reported.current) return;
      reported.current = term;
      onSearch(term);
    }, SEARCH_DEBOUNCE_MS);
  };

  return (
    <TextField
      label={label}
      type="search"
      maxLength={100}
      placeholder="Name or email"
      value={text}
      onChange={(event) => handleChange(event.target.value)}
    />
  );
}
