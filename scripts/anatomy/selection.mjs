// Which BodyParts3D parts go into Nervo's anatomy model, and on which layer.
// Concept ids are FMA ids from isa_/partof_element_parts.txt (BodyParts3D 4.0).
// Rules run in order and the first match wins, so vessels inside the heart,
// liver and lungs land on the vessel layer, not on the organ.
// Muscles, ligaments and fascia are left out.

export const RULES = [
  { layer: "skin", concepts: ["FMA7163"] },
  {
    layer: "nerves",
    // spinal cord (central canal), nerves (cranial nerve branches in the orbit)
    concepts: ["FMA7647", "FMA65132", "FMA50863", "FMA5865", "FMA5884"],
  },
  { layer: "brain", concepts: ["FMA50801"] },
  // artery, vein, pulmonary venous tree, region of vascular tree organ
  { layer: "vessels", concepts: ["FMA50720", "FMA50723", "FMA49907", "FMA50722"] },
  {
    layer: "skeleton",
    // bone organ, cartilage organ, costal cartilage, tooth
    concepts: ["FMA5018", "FMA55107", "FMA7591", "FMA12516"],
  },
  {
    layer: "organs",
    concepts: [
      "FMA7088", // heart
      "FMA7309", // right lung
      "FMA7310", // left lung
      "FMA7197", // liver
      "FMA7202", // gallbladder
      "FMA7148", // stomach
      "FMA7131", // esophagus
      "FMA7394", // trachea
      "FMA7206", // duodenum
      "FMA7200", // small intestine
      "FMA7201", // large intestine
      "FMA14544", // rectum
      "FMA7198", // pancreas
      "FMA7196", // spleen
      "FMA7204", // right kidney
      "FMA7205", // left kidney
      "FMA15900", // urinary bladder
      "FMA12514", // right eyeball
      "FMA12515", // left eyeball
    ],
  },
];

/** Vessel parts inside these concepts are arteries; the rest are veins. */
export const ARTERIAL = ["FMA50720", "FMA86187", "FMA49894"];

export const LAYERS = ["skeleton", "nerves", "vessels", "brain", "organs", "skin"];

/**
 * Named groups written into the manifest with the parts they contain, so the
 * viewer can select a whole region (search, Nervo organ anchors) without the
 * BodyParts3D lists.
 */
export const GROUPS = [
  "FMA50801", // brain
  "FMA62000", // telencephalon
  "FMA61819", // left cerebral hemisphere
  "FMA67292", // right cerebral hemisphere
  "FMA62001", // diencephalon
  "FMA72713", // right hippocampus
  "FMA72714", // left hippocampus
  "FMA79876", // brainstem
  "FMA67944", // cerebellum
  "FMA7647", // spinal cord
  "FMA46565", // skull
  "FMA13478", // vertebral column
  "FMA9713", // right hand
  "FMA9714", // left hand
  "FMA11343", // right foot
  "FMA11344", // left foot
  "FMA55108", // laryngeal cartilage
  "FMA7088", // heart
  "FMA3734", // aorta
  "FMA7309", // right lung
  "FMA7310", // left lung
  "FMA7197", // liver
  "FMA12514", // right eyeball
  "FMA12515", // left eyeball
];
