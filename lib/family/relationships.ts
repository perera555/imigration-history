/** Family relationships (shared by the server and the forms). */
export const RELATIONSHIPS = [
  "Father",
  "Mother",
  "Husband",
  "Wife",
  "Son",
  "Daughter",
  "Brother",
  "Sister",
  "Grandfather",
  "Grandmother",
  "Grandson",
  "Granddaughter",
  "Uncle",
  "Aunt",
  "Cousin",
  "Guardian",
  "Other",
] as const;

export const isRelationship = (v: string) => (RELATIONSHIPS as readonly string[]).includes(v);
