import { useState } from "react";
import { expertMark, expertPortrait } from "../models";

export function ModelMark({ model = "", small = false }) {
  const portrait = expertPortrait(model);
  const [failedImage, setFailedImage] = useState(null);
  return (
    <span
      className={`model-mark expert-${model} ${portrait ? "portrait-mark" : ""} ${small ? "small" : ""}`}
      aria-hidden="true"
    >
      {portrait && failedImage !== portrait.image ? (
        <img src={portrait.image} alt="" width="44" height="44" onError={() => setFailedImage(portrait.image)} />
      ) : expertMark(model)}
    </span>
  );
}
