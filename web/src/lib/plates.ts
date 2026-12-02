// Public-domain engravings, hotlinked from Wikimedia Commons as in the prototype.
// Every one is credited in PlatesCredit. If one fails to load, its section reads on plain black.
const W = "https://upload.wikimedia.org/wikipedia/commons";

export const PLATES = {
  frontis: `${W}/thumb/e/e6/Frontispiece_to_Frankenstein_1831.jpg/1280px-Frontispiece_to_Frankenstein_1831.jpg`,
  aldini: `${W}/thumb/2/27/Giovanni_Aldini,_galvanism_experiments_Wellcome_L0007024.jpg/1280px-Giovanni_Aldini,_galvanism_experiments_Wellcome_L0007024.jpg`,
  corpse: `${W}/thumb/c/c8/A_Galvanised_Corpse.jpg/1280px-A_Galvanised_Corpse.jpg`,
  shadow: `${W}/thumb/c/c2/Dore_raven_shadow2.jpg/1280px-Dore_raven_shadow2.jpg`,
  brain: `${W}/thumb/3/3a/1543,_Andreas_Vesalius%27_Fabrica,_Base_Of_The_Brain.jpg/960px-1543,_Andreas_Vesalius%27_Fabrica,_Base_Of_The_Brain.jpg`,
  heart: `${W}/5/5f/Gray491.png`,
  hand: `${W}/thumb/f/ff/Vesalius_Fabrica_p164.jpg/960px-Vesalius_Fabrica_p164.jpg`,
  raven: `${W}/thumb/6/62/Paul_Gustave_Dore_Raven1.jpg/1280px-Paul_Gustave_Dore_Raven1.jpg`,
} as const;

export type PlateName = keyof typeof PLATES;
