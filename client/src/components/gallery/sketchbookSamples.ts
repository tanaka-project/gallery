export type Study = { tag: string; path?: string; text?: string; caption?: string; sideways?: boolean }
function picture(tag: string, path: string, caption?: string): Study {
  return { tag, path, caption }
}
function words(tag: string, ...variants: string[]): Study[] {
  return variants.map(text => ({ tag, text }))
}
function face(tag: string, caption: string, path: string): Study {
  return { tag, caption, path, sideways: true }
}

export const studies = [
  { title: 'Little sketches', items: [
    picture('ahoge', 'M2 25Q8 20 14 24M8 22C-1 1 19 3 12 13M3 5V11M1 8H5'),
    picture('wings', 'M7 21C9 12 3 13 1 8Q0 14 4 16L1 15Q2 19 5 19L3 20Q4 23 7 21ZM9 21C7 12 13 13 15 7Q16 13 12 16L15 15Q14 19 11 19L13 20Q12 23 9 21Z'),
    picture('halo', 'M1 18C0 13 15 10 15 14S1 22 1 18M3 10L2 7M8 9L9 5M13 10L15 8'),
    picture('glasses', 'M7 16C7 10 0 12 1 17S8 21 7 16L9 15C9 10 16 9 15 15S9 20 9 15M2 13L4 9M14 11L13 8'),
    picture('fang', 'M1 12Q8 15 15 11Q10 26 1 12M9 14L11 17L13 13'),
    picture('sword', 'M10 3L8 9M4 7L13 10M6 9L3 25L7 21L10 10M1 27L13 25M8 3L12 4'),
    picture('rabbit_ears', 'M4 17C-1 2 6 0 7 16H9C9 1 18 5 14 10L12 8L12 17C21 30 -5 30 4 17M5 20V21M11 20V21M7 23H9'),
    picture('v', 'M4 17C-3 1 3 0 7 14C12 -3 16 4 10 15Q17 15 13 23Q8 31 3 23Q-1 16 5 17L9 20M12 15Q5 13 8 18L11 19'),
    picture('fox_ears', 'M3 16L1 6L7 12H9L15 5L13 16L15 18L8 25L1 18ZM4 16L6 18M12 16L10 18M7 21H9'),
    picture('book', 'M8 12Q5 9 1 10L2 21Q5 20 8 23Q11 20 15 20L14 9Q11 9 8 12V23M4 14L6 15M10 14L12 13'),
    picture('bird', 'M3 13Q1 7 6 10Q13 8 13 16L15 19Q2 26 2 16L1 15ZM6 14H6.3M7 17Q9 20 11 16M6 22L5 25M10 22V25'),
    picture('headphones', 'M1 17C0 2 16 2 15 17M1 14L4 13V20H1ZM15 14L12 13V20H15ZM13 20Q15 24 9 25T6 30'),
    picture('umbrella', 'M1 16Q6 2 15 13Q12 11 10 15Q7 13 6 16Q4 14 1 16M7 7L10 24Q10 29 6 26M3 4L1 8M14 2L12 6'),
    picture('fire', 'M8 27Q-2 24 3 13L5 17Q9 12 6 4Q13 9 12 16L14 13Q17 24 8 27M6 20V21M11 20V21M7 23H9'),
    picture('bandaid', 'M2 22L9 8C11 4 17 7 14 12L7 25C5 29 0 26 2 22M5 16L10 19M7 12L12 15M5 23H5.2M12 10H12.2'),
    picture('cake', 'M1 17L10 12L15 17V24L1 25ZM1 17H15M1 20Q5 23 8 20T15 20M8 14V9M8 6Q5 5 9 2L8 6'),
    picture('ice_cream', 'M3 15L8 29L13 15ZM5 16L10 21M11 16L6 21M3 15Q0 14 3 10C3 2 13 2 13 10Q17 15 13 15Q12 22 10 15'),
    picture('strawberry', 'M8 25Q-6 10 8 11Q22 9 8 25M8 11L4 7L8 9L10 5L10 9L14 8L10 12M5 15V16M10 14V15M8 19V20'),
    picture('skull', 'M4 20C-5 8 18 1 15 16L12 20V24H4ZM5 14V16M11 14V16M8 18V19M7 22V24M10 22V24'),
    picture('paw_print', 'M2 10Q5 3 8 10Q8 12 5 11Q1 13 2 10M1 6V5M4 4V3M7 4V3M9 7V6M8 23Q11 16 14 23Q15 26 11 24Q7 26 8 23M6 20V19M9 17V16M12 17V16M15 20V19'),
    picture('cherry_blossoms', 'M3 8Q0 1 7 3L3 8M11 17Q7 12 14 11L11 17M3 29Q2 22 8 24L3 29'),
    picture('bubbles', 'M3 24a4 4 0 1 0 8 0a4 4 0 1 0-8 0M5 23L6 22M9 13a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M4 6a1 1 0 1 0 2 0a1 1 0 1 0-2 0'),
    picture('feathers', 'M2 28Q10 17 12 9M5 22Q2 9 14 4L13 14L10 16L12 16Q11 20 5 22'),
    picture('water', 'M2 2V11Q2 15 5 11V6Q7 2 8 7V18Q10 22 12 18V3M9 24Q5 30 9 30T9 24'),
  ]},
  { title: 'Manga SFX', items: [
    ...words('blush', 'ドキッ'), ...words('sweatdrop', 'タラッ'), ...words('sparkle', 'キラキラ'),
    ...words('tears', 'ぽろぽろ'), ...words('embarrassed', 'てれっ'), ...words('crying', 'しくしく'),
    ...words('eating', 'もぐもぐ'), ...words('trembling', 'ぷるぷる'), ...words('sleeping', 'すやぁ'),
    ...words('kiss', 'ちゅっ'), ...words('surprised', 'えっ!?'), ...words('angry', 'ムカッ'),
    ...words('pout', 'むぅ'), ...words('smug', 'ドヤッ'), ...words('laughing', 'あはは'), ...words('drunk', 'ふらふら'),
  ]},
  { title: 'Tanaka says', commentary: true, items: [
    ...words('food', 'mine!', 'hungry...', '!!!'), ...words('cake', 'for me?', 'nom nom'),
    ...words('ahoge', 'antenna!'), ...words('cat_ears', 'nya~', 'meow.'),
    ...words('dog', 'woof!', 'good boy'), ...words('rabbit_ears', 'hop!'), ...words('chibi', 'smol', 'tiny!!'),
    ...words('glasses', 'smart.'), ...words('smug', 'heh.'), ...words('pout', 'hmph!'),
    ...words('crying', 'nooo...'), ...words('kiss', 'chu~'), ...words('sleeping', 'shhh...'),
    ...words('fire', 'hot!!'), ...words('sword', 'SHING!'), ...words('ghost', 'boo!'),
    ...words('drunk', 'hic!'), ...words('tanaka_(fate)', 'ME!!', '田中です！', 'not Nakata!', '中田田中!!'),
  ]},
  { title: 'Kaomoji', kaomoji: true, items: [
    face(':3', '(・ω・)', 'M5 2Q0 8 5 14M27 2Q32 8 27 14M8 7H8.4M24 7H24.4M12 7Q11 14 16 9Q21 14 20 7'),
    face('>_<', '(>﹏<)', 'M4 2Q0 8 4 14M28 2Q32 8 28 14M7 5L11 8L7 11M25 5L21 8L25 11M12 12L14 10L16 12L18 10L20 12'),
    face('@_@', '(@_@)', 'M4 2Q0 8 4 14M28 2Q32 8 28 14M12 11C4 14 5 1 11 5S8 11 9 8L10 7M24 11C16 14 17 1 23 5S20 11 21 8L22 7M14 12H18'),
    face('one_eye_closed', '(^_−)☆', 'M4 2Q0 8 4 14M21 2Q25 8 21 14M6 8L8 5L10 8M14 7H18M10 11H14M24 6L31 5L25 10L27 2L30 10Z'),
    picture('spoken_ellipsis', 'M8 8V8.6M7.7 16V16.6M8.2 24V24.6', '・・・'),
    picture('spoken_question_mark', 'M3 11C2 4 15 5 13 12Q12 15 8 17V20M8 24V25', '？'),
    picture('spoken_exclamation_mark', 'M4 6L5 19M12 5L10 19M5 24V25M10 24V25', '!!'),
    face('smug', '(￣▽￣)', 'M4 2Q0 8 4 14M28 2Q32 8 28 14M6 6H12M20 6H26M12 8L16 13L20 8Z'),
    face('pout', '( •̀ へ •́ )', 'M5 2Q-1 9 5 14M27 2Q33 9 27 14M7 4L12 6M20 6L25 4M10 8V9M22 8V9M12 12L16 9L20 12'),
  ]},
  { title: 'NSFW', items: [
    picture('nude', 'M1 13L15 12V18L1 19ZM2 17L4 14L5 18L7 13L8 18L10 13L11 17L14 13L13 17'),
    ...words('nude', 'oops!'), ...words('tongue_out', 'てへっ'),
    picture('tongue_out', 'M1 12Q9 16 15 11M3 13Q9 23 13 13M7 17Q6 26 12 23Q15 21 12 16M10 17V20'),
    ...words('no_panties', '?!'),
    picture('no_panties', 'M1 12Q8 14 15 12L14 16Q10 16 9 21H7Q6 16 2 16ZM2 24L14 8'),
    picture('heart-shaped_pupils', 'M4 17C-2 12 2 8 4 12C7 8 9 12 4 17M12 17C6 12 10 8 12 12C15 8 17 12 12 17M5 20Q8 25 11 20'),
    picture('steam', 'M4 17C7 13 1 13 4 8M8 16C11 12 5 11 8 6M12 17C15 13 9 13 12 8M4 19C-6 26 22 26 12 19', '♨'),
    picture('bondage', 'M1 25C3 18 19 10 12 7S3 20 10 21S16 12 7 12S-1 22 6 19L14 10M10 21L15 25'),
    picture('rope', 'M3 2C-4 12 17 17 10 30M6 2C-1 12 20 17 13 30M2 7L5 5M5 12L7 9M9 16L11 14M11 21L14 19M11 27L14 25'),
    picture('lingerie', 'M4 2V30M7 2V30M7 2Q18 6 7 11Q18 16 7 21Q18 26 7 30M9 6V7M9 16V17M9 25V26'),
    ...words('heavy_breathing', 'はぁ…'),
    picture('leash', 'M1 8Q7 11 15 7L14 13Q7 16 2 13ZM8 14C3 15 7 21 10 17L8 14M8 17V22M8 21Q13 24 9 26L7 23ZM9 26L7 30'),
    picture('blindfold', 'M2 12L14 11V17L2 18ZM3 15L13 14M13 17Q15 24 10 26M13 18L15 22'),
  ]},
  { title: 'Tag combinations', items: [
    picture('cat_ears + sleeping', 'M3 17L2 11L7 15H10L14 11L13 17Q16 25 8 25Q0 25 3 17M4 19Q5 21 6 19M10 19Q11 21 12 19M3 7H7L3 10H7M9 2H15L9 7H14'),
    picture('rabbit_ears + food', 'M3 28Q2 6 12 12Q15 15 3 28M8 11L7 5M10 11L13 3M11 12L15 9M4 15L7 16M8 19L10 20'),
    picture('rain + umbrella', 'M2 5L1 9M8 2L6 6M14 4L12 8M1 18Q8 3 15 18Q12 15 10 18Q8 15 6 18Q4 15 1 18M8 10V26Q8 30 12 26M3 21L1 25M15 21L13 25'),
    picture('moon + sleeping', 'M10 12C-5 13 1 35 15 25C7 26 4 18 10 12ZM3 19Q4 21 5 19M10 15H14L10 19H14M5 4H12L5 9H12'),
    picture('wings + halo', 'M4 6C2 2 14 2 12 6Q8 8 4 6M4 14C4 8 12 8 12 14S4 20 4 14M5 18L1 14Q0 22 5 22L4 27H12L11 22Q16 22 15 14L11 18M6 13V14M10 13V14'),
    picture('horns + demon_tail', 'M3 13L1 6L6 10H10L15 6L13 13Q16 21 8 21Q0 21 3 13M4 14L6 15M12 14L10 15M6 17Q8 20 10 17M8 21Q15 30 3 27L5 24L1 25L3 28'),
    picture('snow + winter', 'M4 12C4 5 12 5 12 12S4 18 4 12M5 16C-6 31 22 31 11 16M6 11V12M10 11V12M4 17H12L13 21M8 21V22M2 5H2.2M14 3V4'),
    picture('tears + smile', 'M2 14Q4 9 6 14M10 14Q12 9 14 14M4 17Q8 24 12 17M2 16Q-1 22 2 22T2 16M14 16Q11 22 14 22T14 16'),
    ...words('cake + birthday', 'HBD!!'), ...words('glasses + book', 'studying...'),
    ...words('tanaka_(fate) + food', 'MINE!!'),
  ]},
]

// These are only eligible in matching searches, never as generic tag reactions.
export const characterNotes = [
  picture('alternate_costume', 'M5 8C4 3 12 3 10 8L8 10V13L1 20Q0 22 3 22L14 21Q16 20 8 13M4 25L12 24'),
  ...words('alternate_costume', 'new look!', 'cute!', '10/10'),
  picture('alternate_hairstyle', 'M4 19L13 5M12 19L3 6M5 19C0 16 0 27 5 24Q8 22 5 19M11 19C16 16 16 27 11 24Q8 22 11 19'),
  picture('alternate_hair_length', 'M4 4C-2 17 13 15 3 27M8 3Q4 10 10 15T7 29M13 5Q10 10 14 14'),
  picture('alternate_hair_color', 'M6 17L12 4Q15 1 14 6L9 19ZM6 17Q2 17 3 22L1 26Q11 25 9 19M4 21L3 24'),
  ...words('alternate_breast_size', '?!', 'えっ!?'),
  ...words('aged_up', '+ YEARS'), ...words('aged_down', 'smol again'),
  picture('genderbend', 'M11 15A5 5 0 1 1 1 15A5 5 0 1 1 11 15M10 11L15 5H10M15 5V10M6 20V28M2 24H10'),
  picture('cosplay', 'M1 13Q4 9 8 13Q12 9 15 13L13 18L9 17L8 15L6 18L2 17ZM4 14H5M11 14H12M3 22Q8 19 13 22'),
  ...words('cosplay', 'who?!'),
  picture('character_swap', 'M2 7Q7 7 9 17T14 23M10 24L14 23L13 19M2 24Q5 24 7 13T14 7M10 4L14 7L11 10'),
  picture('alternate_universe', 'M7 28V18Q7 13 3 10V4M7 19Q7 15 13 12V5M1 7L3 4L5 7M10 8L13 5L15 8M4 25H10'),
]
export const artistNotes = [
  ...words('rare character', 'guest!', 'RARE!'),
  picture('rare character', 'M2 8L12 6L15 23L4 25ZM5 14L11 13L7 18L8 10L11 17ZM6 22L12 21M2 3V6M1 5H4', 'Guest card'),
  ...words('rare series', 'SSR!', 'new world?'),
  ...words('tanaka_(fate)', 'ME?!'),
]
