// Builds src/content/stories.json: short stories in Arabic (V2 corpus, vocalized), English, French and Spanish.
//   node tools/build-stories.mjs
// Only questions whose answer and distractors are illustrated words in the four languages are kept,
// so children answer by tapping a picture. Translations to review by teachers before publication.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const { default: source } = await import(new URL('legacy/arabic-v2/tools/corpus/source/stories.js', root));

/** slug → { en, fr }: [title, sentences[], question stems[] (same order as the kept Arabic questions)]. */
const TRANSLATIONS = {
  'sami-ball': {
    en: ["Sami's ball", ['Sami played with the ball in the garden.', 'Sami threw the ball high.', 'The ball fell into the tree.', 'Dad came and got the ball down.', 'Sami was happy and thanked his dad.'], ['Who got the ball down?']],
    fr: ['Le ballon de Sami', ['Sami a joué au ballon dans le jardin.', 'Sami a lancé le ballon très haut.', "Le ballon est tombé dans l'arbre.", 'Papa est venu faire descendre le ballon.', 'Sami était content et a remercié son papa.'], ['Qui a fait descendre le ballon ?']]
  },
  'layla-cat': {
    en: ["Layla's cat", ['Layla has a little cat.', 'The cat is white and soft.', 'The cat drank the milk.', 'Then it slept on the pillow.'], ['What did the cat drink?', 'Where did the cat sleep?']],
    fr: ['Le chaton de Layla', ['Layla a un petit chaton.', 'Le chaton est blanc et tout doux.', 'Le chaton a bu le lait.', "Puis il a dormi sur l'oreiller."], ["Qu'a bu le chaton ?", 'Où a dormi le chaton ?']]
  },
  'grandpa-farm': {
    en: ["At Grandpa's farm", ["We went to Grandpa's farm.", 'We saw a cow and a sheep.', 'Grandpa milked the cow.', 'We drank the fresh milk.', 'It was a lovely day.'], ['What did we drink?']],
    fr: ['À la ferme de papi', ['Nous sommes allés à la ferme de papi.', 'Nous avons vu une vache et un mouton.', 'Papi a trait la vache.', 'Nous avons bu le lait frais.', "C'était une belle journée."], ["Qu'avons-nous bu ?"]]
  },
  'little-bird': {
    en: ['The little bird', ['The bird built a nest in the tree.', 'The bird laid three eggs.', 'Little chicks came out of the eggs.', 'The bird fed the chicks.'], ['Where did the bird build its nest?']],
    fr: ['Le petit oiseau', ["L'oiseau a construit un nid dans l'arbre.", "L'oiseau a pondu trois œufs.", 'De petits oisillons sont sortis des œufs.', "L'oiseau a nourri les oisillons."], ["Où l'oiseau a-t-il construit son nid ?"]]
  },
  'zoo-trip': {
    en: ['A trip to the zoo', ['The class went to the zoo.', 'The children saw a big lion.', 'The children watched a tall giraffe.', 'The elephant ate lots of bananas.', 'The children came back happy.'], ['What did the elephant eat?', 'Who ate the bananas?']],
    fr: ['Au zoo', ['La classe est allée au zoo.', 'Les enfants ont vu un grand lion.', 'Les enfants ont regardé une grande girafe.', "L'éléphant a mangé beaucoup de bananes.", 'Les enfants sont rentrés tout contents.'], ["Qu'a mangé l'éléphant ?", 'Qui a mangé les bananes ?']]
  },
  'maryam-draws': {
    en: ['Maryam draws', ['Maryam took paper and colours.', 'She drew a big house.', 'She coloured the house red.', 'Maryam hung the drawing on the wall.'], ['Where did Maryam hang the drawing?']],
    fr: ['Maryam dessine', ['Maryam a pris du papier et des couleurs.', 'Elle a dessiné une grande maison.', 'Elle a colorié la maison en rouge.', 'Maryam a accroché le dessin au mur.'], ['Où Maryam a-t-elle accroché le dessin ?']]
  },
  'khalid-fish': {
    en: ['Khalid and the fish', ['Khalid went to the river with his dad.', 'They sat on the bank.', 'Khalid caught a big fish.', 'Then he put it back in the water.'], ['What did Khalid catch?']],
    fr: ['Khalid et le poisson', ['Khalid est allé à la rivière avec son papa.', "Ils se sont assis au bord de l'eau.", 'Khalid a pêché un gros poisson.', "Puis il l'a remis dans l'eau."], ["Qu'a pêché Khalid ?"]]
  },
  'beach-day': {
    en: ['A day at the beach', ['The family went to the beach.', 'Zaid built a sandcastle.', 'His sister collected shells.', 'Dad swam in the sea.'], ['Who swam in the sea?']],
    fr: ['Une journée à la plage', ['La famille est allée à la plage.', 'Zaid a construit un château de sable.', 'Sa sœur a ramassé des coquillages.', 'Papa a nagé dans la mer.'], ['Qui a nagé dans la mer ?']]
  },
  'grandma-gift': {
    en: ["Grandma's gift", ['Huda visited her grandma.', 'Huda carried a gift.', 'Grandma opened the gift and was happy.', 'The gift was a red scarf.'], ['What was the gift?']],
    fr: ['Le cadeau de mamie', ['Huda a rendu visite à sa mamie.', 'Huda portait un cadeau.', 'Mamie a ouvert le cadeau et elle était contente.', 'Le cadeau était une écharpe rouge.'], ['Quel était le cadeau ?']]
  },
  'busy-bee': {
    en: ['The busy bee', ['The bee flew from flower to flower.', 'The bee collected nectar.', 'The bee went back to the hive.', 'The bees made delicious honey.'], ['What did the bees make?']],
    fr: ["L'abeille travailleuse", ["L'abeille a volé de fleur en fleur.", "L'abeille a récolté le nectar.", "L'abeille est rentrée à la ruche.", 'Les abeilles ont fait un miel délicieux.'], ["Qu'ont fait les abeilles ?"]]
  },
  'little-chick': {
    en: ['The little chick', ['A chick came out of the egg.', 'The chick was yellow and small.', 'The chick walked behind its mother.', 'The chick ate grains of wheat.'], ['Where did the chick come out of?', 'What colour was the chick?']],
    fr: ['Le petit poussin', ["Un poussin est sorti de l'œuf.", 'Le poussin était jaune et petit.', 'Le poussin marchait derrière sa maman.', 'Le poussin a mangé des grains de blé.'], ['D’où est sorti le poussin ?', 'De quelle couleur était le poussin ?']]
  },
  'washing-car': {
    en: ['We wash the car', ['Dad brought a bucket and a sponge.', 'We washed the car with water and soap.', 'My brother played with the water and laughed.', 'The car became clean and shiny.'], ['What did Dad bring?']],
    fr: ['On lave la voiture', ['Papa a apporté un seau et une éponge.', "Nous avons lavé la voiture avec de l'eau et du savon.", "Mon frère a joué avec l'eau et il a ri.", 'La voiture est devenue propre et brillante.'], ["Qu'a apporté papa ?"]]
  },
  'zaid-bike': {
    en: ["Zaid's bike", ['Dad bought Zaid a blue bicycle.', 'Zaid learned to ride the bicycle.', 'Zaid fell once, then he got up.', 'Now Zaid rides the bicycle on his own.'], ['What did Dad buy for Zaid?']],
    fr: ['Le vélo de Zaid', ['Papa a acheté un vélo bleu à Zaid.', 'Zaid a appris à faire du vélo.', "Zaid est tombé une fois, puis il s'est relevé.", 'Maintenant, Zaid fait du vélo tout seul.'], ["Qu'a acheté papa à Zaid ?"]]
  },
  'hungry-cat': {
    en: ['The hungry cat', ['The cat was hungry.', 'The cat looked for food in the kitchen.', 'The cat found a fish on the table.', 'It ate the fish and then slept.'], ['What did the cat find?']],
    fr: ['Le chat qui avait faim', ['Le chat avait faim.', 'Le chat a cherché à manger dans la cuisine.', 'Le chat a trouvé un poisson sur la table.', 'Il a mangé le poisson, puis il a dormi.'], ["Qu'a trouvé le chat ?"]]
  },
  'strong-wind': {
    en: ['The strong wind', ['A strong wind blew.', "Grandpa's hat flew away.", 'Sami ran after the hat.', 'Sami caught the hat and gave it to his grandpa.'], ['What flew away?']],
    fr: ['Le vent fort', ['Un vent très fort a soufflé.', "La casquette de papi s'est envolée.", 'Sami a couru après la casquette.', "Sami a attrapé la casquette et l'a rendue à son papi."], ["Qu'est-ce qui s'est envolé ?"]]
  },
  picnic: {
    en: ['A picnic', ['The family went on a picnic.', 'The family sat under a big tree.', 'Everyone ate sandwiches and fruit.', 'The children played ball until the evening.'], ['Where did the family sit?']],
    fr: ['Le pique-nique', ['La famille est partie en pique-nique.', "La famille s'est assise sous un grand arbre.", 'Tout le monde a mangé des sandwichs et des fruits.', "Les enfants ont joué au ballon jusqu'au soir."], ["Où s'est assise la famille ?"]]
  },
  'lost-puppy': {
    en: ['The lost puppy', ['Zaid found a puppy in the street.', 'The puppy was scared and hungry.', 'Zaid gave it water and food.', "Zaid looked for the puppy's owner.", 'The owner was happy and thanked Zaid.'], ['What did Zaid give the puppy?']],
    fr: ['Le chiot perdu', ['Zaid a trouvé un chiot dans la rue.', 'Le chiot avait peur et il avait faim.', "Zaid lui a donné de l'eau et à manger.", 'Zaid a cherché le maître du chiot.', 'Le maître était content et a remercié Zaid.'], ["Qu'a donné Zaid au chiot ?"]]
  },
  'moon-night': {
    en: ['Moonlit night', ['At night, Huda looked at the sky.', 'Huda saw a big moon.', 'The stars were shining.', 'Huda said: how beautiful the sky is!'], ['What did Huda see?']],
    fr: ['La nuit de la lune', ['La nuit, Huda a regardé le ciel.', 'Huda a vu une grosse lune.', 'Les étoiles brillaient.', 'Huda a dit : comme le ciel est beau !'], ["Qu'a vu Huda ?"]]
  },
  'market-trip': {
    en: ['At the market', ['My mum went to the market.', 'My mum bought vegetables and fruit.', 'She also bought fresh fish.', 'I carried the basket with her.'], ['What did I carry?']],
    fr: ['Au marché', ['Maman est allée au marché.', 'Maman a acheté des légumes et des fruits.', 'Elle a aussi acheté du poisson frais.', "J'ai porté le panier avec elle."], ["Qu'est-ce que j'ai porté ?"]]
  },
  'camel-desert': {
    en: ['The camel in the desert', ['The camel lives in the desert.', 'The camel walks on the sand.', 'The camel can go a long time without water.', 'The camel carries people and things.'], ['Where does the camel live?']],
    fr: ['Le chameau dans le désert', ['Le chameau vit dans le désert.', 'Le chameau marche sur le sable.', 'Le chameau peut rester longtemps sans boire.', 'Le chameau porte les gens et les bagages.'], ['Où vit le chameau ?']]
  },
  'fruit-salad': {
    en: ['Fruit salad', ['Mum cut the apples and the bananas.', 'She added grapes and strawberries.', 'She put the fruit on a big plate.', 'We ate the delicious salad.'], ['What did Mum add with the strawberries?', 'Where did Mum put the fruit?']],
    fr: ['La salade de fruits', ['Maman a coupé les pommes et les bananes.', 'Elle a ajouté du raisin et des fraises.', 'Elle a mis les fruits dans une grande assiette.', 'Nous avons mangé la délicieuse salade.'], ["Qu'a ajouté maman avec les fraises ?", 'Où maman a-t-elle mis les fruits ?']]
  },
  butterfly: {
    en: ['The colourful butterfly', ['Layla saw a butterfly in the garden.', 'The butterfly was colourful and pretty.', 'The butterfly landed on a red rose.', 'Then it flew far away.'], ['What did the butterfly land on?']],
    fr: ['Le papillon multicolore', ['Layla a vu un papillon dans le jardin.', 'Le papillon était coloré et très joli.', "Le papillon s'est posé sur une rose rouge.", "Puis il s'est envolé très loin."], ["Sur quoi s'est posé le papillon ?"]]
  },
  'grandpa-garden': {
    en: ["In Grandpa's garden", ['Grandpa grows tomatoes in his garden.', 'I helped Grandpa pick the tomatoes.', 'We put the tomatoes in a basket.', 'Grandma made a tasty salad.'], ['What does Grandpa grow?']],
    fr: ['Dans le jardin de papi', ['Papi fait pousser des tomates dans son jardin.', "J'ai aidé papi à cueillir les tomates.", 'Nous avons mis les tomates dans un panier.', 'Mamie a préparé une bonne salade.'], ['Que fait pousser papi ?']]
  },
  'new-shoes': {
    en: ['The new shoes', ['Dad bought me new shoes.', 'The shoes are blue.', 'I put on the shoes and walked around the house.', 'The shoes were very comfortable.'], ['What colour are the shoes?']],
    fr: ['Les chaussures neuves', ["Papa m'a acheté des chaussures neuves.", 'Les chaussures sont bleues.', "J'ai mis les chaussures et j'ai marché dans la maison.", 'Les chaussures étaient très confortables.'], ['De quelle couleur sont les chaussures ?']]
  },
  'night-sky': {
    en: ['The sky at night', ['At night, the stars appear.', 'The moon lights up the sky.', 'Sometimes the moon is a crescent.', 'And sometimes it is a full moon.'], ['What lights up the sky?']],
    fr: ['Le ciel la nuit', ['La nuit, les étoiles apparaissent.', 'La lune éclaire le ciel.', 'Parfois, la lune est un croissant.', "Et parfois, c'est une pleine lune."], ["Qu'est-ce qui éclaire le ciel ?"]]
  },
  'dog-runs': {
    en: ['The dog', ['The dog ran in the garden.', 'Then it drank the water.'], ['What did the dog drink?']],
    fr: ['Le chien', ['Le chien a couru dans le jardin.', "Puis il a bu l'eau."], ["Qu'a bu le chien ?"]]
  },
  'apple-snack': {
    en: ['The apple', ['Zaid ate a red apple.'], ['What did Zaid eat?']],
    fr: ['La pomme', ['Zaid a mangé une pomme rouge.'], ["Qu'a mangé Zaid ?"]]
  },
  'drawing-sun': {
    en: ['The drawing', ['Ali drew a yellow sun.'], ['What did Ali draw?']],
    fr: ['Le dessin', ['Ali a dessiné un soleil jaune.'], ["Qu'a dessiné Ali ?"]]
  },
  'the-gift': {
    en: ['The gift', ['Salma gave her mum a rose.'], ['What did Salma give her mum?']],
    fr: ['Le cadeau', ['Salma a offert une rose à sa maman.'], ["Qu'a offert Salma à sa maman ?"]]
  },
  'the-horse': {
    en: ['The horse', ['Khalid rode the white horse.'], ['What did Khalid ride?']],
    fr: ['Le cheval', ['Khalid est monté sur le cheval blanc.'], ['Sur quoi Khalid est-il monté ?']]
  },
  'the-milk': {
    en: ['The milk', ['The child drank the milk and fell asleep.'], ['What did the child drink?']],
    fr: ['Le lait', ["L'enfant a bu le lait et s'est endormi."], ["Qu'a bu l'enfant ?"]]
  },
  'the-star': {
    en: ['The star', ['Huda saw a shining star.'], ['What did Huda see?']],
    fr: ["L'étoile", ['Huda a vu une étoile qui brille.'], ["Qu'a vu Huda ?"]]
  }
};

/** slug → Spanish (Spain): [title, sentences[], question stems[]], same shape as TRANSLATIONS. */
const SPANISH = {
  'sami-ball': ['La pelota de Sami', ['Sami jugó con la pelota en el jardín.', 'Sami lanzó la pelota muy alto.', 'La pelota cayó en el árbol.', 'Papá vino y bajó la pelota.', 'Sami se puso contento y dio las gracias a su papá.'], ['¿Quién bajó la pelota?']],
  'layla-cat': ['El gatito de Layla', ['Layla tiene un gatito.', 'El gatito es blanco y suave.', 'El gatito se bebió la leche.', 'Luego durmió sobre la almohada.'], ['¿Qué bebió el gatito?', '¿Dónde durmió el gatito?']],
  'grandpa-farm': ['En la granja del abuelo', ['Fuimos a la granja del abuelo.', 'Vimos una vaca y una oveja.', 'El abuelo ordeñó la vaca.', 'Bebimos la leche fresca.', 'Fue un día precioso.'], ['¿Qué bebimos?']],
  'little-bird': ['El pajarito', ['El pájaro hizo un nido en el árbol.', 'El pájaro puso tres huevos.', 'De los huevos salieron pajaritos.', 'El pájaro dio de comer a los pajaritos.'], ['¿Dónde hizo el pájaro su nido?']],
  'zoo-trip': ['Una visita al zoo', ['La clase fue al zoo.', 'Los niños vieron un león grande.', 'Los niños miraron una jirafa muy alta.', 'El elefante comió muchos plátanos.', 'Los niños volvieron muy contentos.'], ['¿Qué comió el elefante?', '¿Quién comió los plátanos?']],
  'maryam-draws': ['Maryam dibuja', ['Maryam cogió papel y colores.', 'Dibujó una casa grande.', 'Pintó la casa de rojo.', 'Maryam colgó el dibujo en la pared.'], ['¿Dónde colgó Maryam el dibujo?']],
  'khalid-fish': ['Khalid y el pez', ['Khalid fue al río con su papá.', 'Se sentaron en la orilla.', 'Khalid pescó un pez grande.', 'Luego lo devolvió al agua.'], ['¿Qué pescó Khalid?']],
  'beach-day': ['Un día en la playa', ['La familia fue a la playa.', 'Zaid hizo un castillo de arena.', 'Su hermana recogió conchas.', 'Papá nadó en el mar.'], ['¿Quién nadó en el mar?']],
  'grandma-gift': ['El regalo de la abuela', ['Huda visitó a su abuela.', 'Huda llevaba un regalo.', 'La abuela abrió el regalo y se puso contenta.', 'El regalo era una bufanda roja.'], ['¿Qué era el regalo?']],
  'busy-bee': ['La abeja trabajadora', ['La abeja voló de flor en flor.', 'La abeja recogió néctar.', 'La abeja volvió a la colmena.', 'Las abejas hicieron una miel deliciosa.'], ['¿Qué hicieron las abejas?']],
  'little-chick': ['El pollito', ['Un pollito salió del huevo.', 'El pollito era amarillo y pequeño.', 'El pollito caminaba detrás de su mamá.', 'El pollito comió granos de trigo.'], ['¿De dónde salió el pollito?', '¿De qué color era el pollito?']],
  'washing-car': ['Lavamos el coche', ['Papá trajo un cubo y una esponja.', 'Lavamos el coche con agua y jabón.', 'Mi hermano jugó con el agua y se rio.', 'El coche quedó limpio y brillante.'], ['¿Qué trajo papá?']],
  'zaid-bike': ['La bicicleta de Zaid', ['Papá le compró a Zaid una bicicleta azul.', 'Zaid aprendió a montar en bicicleta.', 'Zaid se cayó una vez y luego se levantó.', 'Ahora Zaid monta en bicicleta él solo.'], ['¿Qué le compró papá a Zaid?']],
  'hungry-cat': ['El gato hambriento', ['El gato tenía hambre.', 'El gato buscó comida en la cocina.', 'El gato encontró un pez en la mesa.', 'Se comió el pez y luego se durmió.'], ['¿Qué encontró el gato?']],
  'strong-wind': ['El viento fuerte', ['Sopló un viento muy fuerte.', 'La gorra del abuelo salió volando.', 'Sami corrió detrás de la gorra.', 'Sami atrapó la gorra y se la dio a su abuelo.'], ['¿Qué salió volando?']],
  picnic: ['El pícnic', ['La familia se fue de pícnic.', 'La familia se sentó debajo de un árbol grande.', 'Todos comieron bocadillos y fruta.', 'Los niños jugaron a la pelota hasta la noche.'], ['¿Dónde se sentó la familia?']],
  'lost-puppy': ['El cachorro perdido', ['Zaid encontró un cachorro en la calle.', 'El cachorro tenía miedo y hambre.', 'Zaid le dio agua y comida.', 'Zaid buscó al dueño del cachorro.', 'El dueño se puso contento y dio las gracias a Zaid.'], ['¿Qué le dio Zaid al cachorro?']],
  'moon-night': ['Noche de luna', ['Por la noche, Huda miró el cielo.', 'Huda vio una luna grande.', 'Las estrellas brillaban.', 'Huda dijo: ¡qué bonito es el cielo!'], ['¿Qué vio Huda?']],
  'market-trip': ['En el mercado', ['Mi mamá fue al mercado.', 'Mi mamá compró verduras y fruta.', 'También compró pescado fresco.', 'Yo llevé la cesta con ella.'], ['¿Qué llevé yo?']],
  'camel-desert': ['El camello en el desierto', ['El camello vive en el desierto.', 'El camello camina sobre la arena.', 'El camello puede pasar mucho tiempo sin beber.', 'El camello lleva personas y cosas.'], ['¿Dónde vive el camello?']],
  'fruit-salad': ['La macedonia', ['Mamá cortó las manzanas y los plátanos.', 'Añadió uvas y fresas.', 'Puso la fruta en un plato grande.', 'Nos comimos la deliciosa macedonia.'], ['¿Qué añadió mamá con las fresas?', '¿Dónde puso mamá la fruta?']],
  butterfly: ['La mariposa de colores', ['Layla vio una mariposa en el jardín.', 'La mariposa era de colores y muy bonita.', 'La mariposa se posó en una rosa roja.', 'Luego se fue volando muy lejos.'], ['¿Dónde se posó la mariposa?']],
  'grandpa-garden': ['En el huerto del abuelo', ['El abuelo cultiva tomates en su huerto.', 'Ayudé al abuelo a coger los tomates.', 'Pusimos los tomates en una cesta.', 'La abuela hizo una ensalada riquísima.'], ['¿Qué cultiva el abuelo?']],
  'new-shoes': ['Los zapatos nuevos', ['Papá me compró zapatos nuevos.', 'Los zapatos son azules.', 'Me puse los zapatos y caminé por la casa.', 'Los zapatos eran muy cómodos.'], ['¿De qué color son los zapatos?']],
  'night-sky': ['El cielo de noche', ['Por la noche salen las estrellas.', 'La luna ilumina el cielo.', 'A veces la luna es una media luna.', 'Y a veces es luna llena.'], ['¿Qué ilumina el cielo?']],
  'dog-runs': ['El perro', ['El perro corrió por el jardín.', 'Luego se bebió el agua.'], ['¿Qué bebió el perro?']],
  'apple-snack': ['La manzana', ['Zaid se comió una manzana roja.'], ['¿Qué se comió Zaid?']],
  'drawing-sun': ['El dibujo', ['Ali dibujó un sol amarillo.'], ['¿Qué dibujó Ali?']],
  'the-gift': ['El regalo', ['Salma le regaló una rosa a su mamá.'], ['¿Qué le regaló Salma a su mamá?']],
  'the-horse': ['El caballo', ['Khalid montó en el caballo blanco.'], ['¿En qué montó Khalid?']],
  'the-milk': ['La leche', ['El niño se bebió la leche y se durmió.'], ['¿Qué bebió el niño?']],
  'the-star': ['La estrella', ['Huda vio una estrella que brillaba.'], ['¿Qué vio Huda?']]
};
for (const [slug, es] of Object.entries(SPANISH)) TRANSLATIONS[slug].es = es;

const words = lang => new Set(JSON.parse(readFileSync(new URL(`src/content/${lang}/words.json`, root), 'utf8')).map(word => word.id));
const illustrated = ['ar', 'en', 'fr', 'es'].map(words);
const everywhere = id => illustrated.every(set => set.has(id));

const stories = [];
for (const story of source) {
  const translation = TRANSLATIONS[story.slug];
  const questions = story.questions.filter(([, , answer, distractors]) => everywhere(answer) && distractors.every(everywhere));
  if (!translation || questions.length === 0) continue;
  for (const lang of ['en', 'fr', 'es']) {
    const [, sentences, stems] = translation[lang];
    if (sentences.length !== story.sentences.length) throw new Error(`${story.slug}/${lang}: ${sentences.length} sentences instead of ${story.sentences.length}`);
    if (stems.length !== questions.length) throw new Error(`${story.slug}/${lang}: ${stems.length} questions instead of ${questions.length}`);
  }
  const text = (lang, title, sentences, stems) => ({
    title: title.normalize('NFC'), sentences: sentences.map(sentence => sentence.normalize('NFC')), questions: stems.map(stem => stem.normalize('NFC'))
  });
  stories.push({
    id: story.slug,
    theme: story.theme,
    size: story.sentences.length <= 2 ? 'micro' : 'story',
    questions: questions.map(([, , answer, distractors, sentence]) => ({ answer, distractors, sentence })),
    text: {
      ar: text('ar', story.title, story.sentences, questions.map(question => question[1])),
      en: text('en', ...translation.en),
      fr: text('fr', ...translation.fr),
      es: text('es', ...translation.es)
    }
  });
}
const missing = Object.keys(TRANSLATIONS).filter(slug => !stories.some(story => story.id === slug));
if (missing.length) throw new Error(`Translated stories not kept: ${missing.join(', ')}`);
writeFileSync(new URL('src/content/stories.json', root), `${JSON.stringify(stories, null, 1)}\n`);
console.log(`${stories.length} stories (${stories.filter(story => story.size === 'micro').length} micro), ${stories.reduce((sum, story) => sum + story.questions.length, 0)} questions`);
