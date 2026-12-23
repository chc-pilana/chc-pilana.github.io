const commonSpellings = {
  anju: 'अंजू', ashish: 'आशीष', hasija: 'हसीजा', kishore: 'किशोर', krishna: 'कृष्णा', kumar: 'कुमार',
  pal: 'पाल', pallavi: 'पल्लवी', pradeep: 'प्रदीप', prajapati: 'प्रजापति', priyanka: 'प्रियांका', pundir: 'पुंडीर',
  rani: 'रानी', ravi: 'रवि', sanjeev: 'संजीव', shankar: 'शंकर', sharma: 'शर्मा', shikha: 'शिखा',
  shiv: 'शिव', sudhir: 'सुधीर', sunita: 'सुनीता', tyagi: 'त्यागी', uma: 'उमा', umita: 'उमीता', yadav: 'यादव',
}

const titles = { dr: 'डॉ.', mr: 'श्री', mrs: 'श्रीमती', ms: 'सुश्री' }
const englishDesignations = {
  'ward attendant': 'वार्ड आया', 'ward boy': 'वार्ड बॉय', pharmacist: 'फार्मेसिस्ट', 'x-ray': 'एक्स-रे',
  nursing: 'नर्सिंग', medical: 'चिकित्सा', pharmacy: 'फार्मेसी', laboratory: 'प्रयोगशाला',
  administration: 'प्रशासन', 'support staff': 'सहायक कर्मचारी',
}

const vowels = {
  a: ['अ', ''], aa: ['आ', 'ा'], ai: ['ऐ', 'ै'], au: ['औ', 'ौ'], e: ['ए', 'े'],
  ee: ['ई', 'ी'], i: ['इ', 'ि'], ii: ['ई', 'ी'], o: ['ओ', 'ो'], oo: ['ऊ', 'ू'], u: ['उ', 'ु'], uu: ['ऊ', 'ू'],
}

const consonants = {
  b: 'ब', bh: 'भ', c: 'क', ch: 'च', chh: 'छ', d: 'द', dh: 'ध', f: 'फ़', g: 'ग', gh: 'घ', h: 'ह',
  j: 'ज', jh: 'झ', k: 'क', kh: 'ख', l: 'ल', m: 'म', n: 'न', p: 'प', ph: 'फ', q: 'क़', r: 'र',
  s: 'स', sh: 'श', t: 'त', th: 'थ', v: 'व', w: 'व', x: 'क्स', y: 'य', z: 'ज़',
}

function hindiWord(word) {
  const lowercase = word.toLowerCase()
  if (Object.hasOwn(commonSpellings, lowercase)) return commonSpellings[lowercase]

  const sounds = lowercase.match(/chh|aa|ai|au|ee|ii|oo|uu|bh|ch|dh|gh|jh|kh|ph|sh|th|[a-z]/g) || []
  let output = ''
  let afterConsonant = false

  for (const [index, sound] of sounds.entries()) {
    const vowel = vowels[sound]
    if (vowel) {
      const finalA = sound === 'a' && index === sounds.length - 1
      output += afterConsonant ? (finalA ? 'ा' : vowel[1]) : vowel[0]
      afterConsonant = false
      continue
    }

    const following = sounds[index + 1]?.[0]
    const nasal = (sound === 'n' && 'kgcjtd'.includes(following || ' ')) || (sound === 'm' && 'pb'.includes(following || ' '))
    if (nasal && vowels[sounds[index - 1]]) {
      output += 'ं'
      continue
    }
    if (afterConsonant) output += '्'
    output += consonants[sound]
    afterConsonant = true
  }
  return output
}

export function hindiName(name) {
  return name.replace(/\b(?:Dr|Mr|Mrs|Ms)\./gi, (title) => titles[title.slice(0, -1).toLowerCase()]).replace(/[A-Za-z]+/g, hindiWord)
}

export function hindiDesignation(designation) {
  const key = designation.toLowerCase()
  if (Object.hasOwn(englishDesignations, key)) return englishDesignations[key]
  return designation.replace(/[A-Za-z]+/g, (word) => /^[A-Z]{2,}$/.test(word) ? word : hindiWord(word))
}
