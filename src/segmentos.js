// Catálogos-modelo por segmento.
// Cada produto: [nome, unidade, preço sugerido, descrição opcional, adicionais opcionais]
// "estoque: false" na categoria = itens preparados na hora (não controla estoque por padrão).
// Os preços são apenas sugestões iniciais: o lojista revisa depois.

const ADIC_LANCHE = [
  { nome: 'Bacon', preco: 4 }, { nome: 'Cheddar', preco: 3 }, { nome: 'Ovo', preco: 2 },
  { nome: 'Hambúrguer extra', preco: 7 }, { nome: 'Catupiry', preco: 3 },
];
const ADIC_ACAI = [
  { nome: 'Leite em pó', preco: 2 }, { nome: 'Leite condensado', preco: 2 }, { nome: 'Granola', preco: 2 },
  { nome: 'Paçoca', preco: 2 }, { nome: 'Banana', preco: 2 }, { nome: 'Morango', preco: 4 },
  { nome: 'Nutella', preco: 6 }, { nome: 'Confete', preco: 2 },
];
const ADIC_PIZZA = [{ nome: 'Borda de catupiry', preco: 10 }, { nome: 'Borda de cheddar', preco: 10 }];

export const SEGMENTOS = [
  {
    id: 'lanchonete', nome: 'Lanchonete / Hamburgueria', icone: '🍔',
    descricao: 'Lanches, porções e bebidas',
    categorias: [
      { nome: 'Lanches', icone: '🍔', estoque: false, produtos: [
        ['X-Burguer', 'un', 18, 'Pão, hambúrguer, queijo e salada', ADIC_LANCHE],
        ['X-Salada', 'un', 20, 'Pão, hambúrguer, queijo, alface e tomate', ADIC_LANCHE],
        ['X-Bacon', 'un', 24, 'Pão, hambúrguer, queijo, bacon e salada', ADIC_LANCHE],
        ['X-Egg', 'un', 22, 'Pão, hambúrguer, queijo, ovo e salada', ADIC_LANCHE],
        ['X-Tudo', 'un', 32, 'Hambúrguer, bacon, ovo, presunto, queijo, calabresa e salada', ADIC_LANCHE],
        ['Misto quente', 'un', 10, 'Pão, presunto e queijo'],
        ['Cachorro-quente', 'un', 14, 'Salsicha, molho, milho, batata palha'],
      ] },
      { nome: 'Porções', icone: '🍟', estoque: false, produtos: [
        ['Batata frita', 'porcao', 25], ['Batata com cheddar e bacon', 'porcao', 35],
        ['Calabresa acebolada', 'porcao', 30], ['Frango a passarinho', 'porcao', 38],
      ] },
      { nome: 'Bebidas', icone: '🥤', produtos: [
        ['Refrigerante lata 350 ml', 'un', 6], ['Refrigerante 2 L', 'un', 13], ['Água mineral 500 ml', 'un', 3.5],
        ['Suco natural 500 ml', 'un', 9], ['Cerveja lata 350 ml', 'un', 6],
      ] },
    ],
  },
  {
    id: 'pizzaria', nome: 'Pizzaria', icone: '🍕', descricao: 'Pizzas, esfihas e bebidas',
    categorias: [
      { nome: 'Pizzas grandes', icone: '🍕', estoque: false, produtos: [
        ['Pizza Mussarela (G)', 'un', 49, 'Molho, mussarela e orégano', ADIC_PIZZA],
        ['Pizza Calabresa (G)', 'un', 52, 'Mussarela, calabresa e cebola', ADIC_PIZZA],
        ['Pizza Frango com Catupiry (G)', 'un', 58, null, ADIC_PIZZA],
        ['Pizza Portuguesa (G)', 'un', 58, 'Presunto, ovo, cebola, ervilha e azeitona', ADIC_PIZZA],
        ['Pizza Quatro Queijos (G)', 'un', 62, null, ADIC_PIZZA],
        ['Pizza Marguerita (G)', 'un', 54, 'Mussarela, tomate e manjericão', ADIC_PIZZA],
      ] },
      { nome: 'Pizzas doces', icone: '🍫', estoque: false, produtos: [
        ['Pizza de Chocolate (G)', 'un', 55], ['Pizza Romeu e Julieta (G)', 'un', 55],
      ] },
      { nome: 'Esfihas', icone: '🥟', estoque: false, produtos: [
        ['Esfiha de carne', 'un', 5], ['Esfiha de queijo', 'un', 5], ['Esfiha de frango', 'un', 5],
      ] },
      { nome: 'Bebidas', icone: '🥤', produtos: [
        ['Refrigerante 2 L', 'un', 13], ['Refrigerante lata 350 ml', 'un', 6], ['Água mineral 500 ml', 'un', 3.5],
      ] },
    ],
  },
  {
    id: 'acaiteria', nome: 'Açaí e Sorveteria', icone: '🍧', descricao: 'Açaí, sorvetes e complementos',
    categorias: [
      { nome: 'Açaí', icone: '🍧', estoque: false, produtos: [
        ['Açaí 300 ml', 'un', 14, null, ADIC_ACAI], ['Açaí 500 ml', 'un', 20, null, ADIC_ACAI],
        ['Açaí 700 ml', 'un', 26, null, ADIC_ACAI], ['Açaí 1 L', 'un', 34, null, ADIC_ACAI],
        ['Açaí no quilo', 'kg', 59.9, 'Monte o seu e pese'],
      ] },
      { nome: 'Sorvetes', icone: '🍦', produtos: [
        ['Sorvete no quilo', 'kg', 54.9], ['Picolé de fruta', 'un', 4], ['Picolé cremoso', 'un', 6],
        ['Pote de sorvete 2 L', 'un', 32],
      ] },
      { nome: 'Bebidas', icone: '🥤', produtos: [
        ['Milkshake 400 ml', 'un', 18], ['Água mineral 500 ml', 'un', 3.5],
      ] },
    ],
  },
  {
    id: 'restaurante', nome: 'Restaurante / Marmitaria', icone: '🍱', descricao: 'Marmitas, pratos e self-service',
    categorias: [
      { nome: 'Marmitas', icone: '🍱', estoque: false, produtos: [
        ['Marmita P', 'un', 16, 'Arroz, feijão, mistura do dia e salada'],
        ['Marmita M', 'un', 20, 'Arroz, feijão, mistura do dia e salada'],
        ['Marmita G', 'un', 25, 'Arroz, feijão, mistura do dia e salada'],
        ['Marmita fitness', 'un', 24, 'Arroz integral, frango grelhado e legumes'],
      ] },
      { nome: 'Self-service', icone: '⚖️', estoque: false, produtos: [
        ['Comida no quilo', 'kg', 69.9], ['Churrasco no quilo', 'kg', 89.9],
      ] },
      { nome: 'Pratos', icone: '🍽️', estoque: false, produtos: [
        ['Prato executivo', 'un', 28], ['Parmegiana', 'un', 38], ['Feijoada (sábado)', 'un', 35],
      ] },
      { nome: 'Bebidas', icone: '🥤', produtos: [
        ['Refrigerante lata 350 ml', 'un', 6], ['Suco natural 500 ml', 'un', 9], ['Água mineral 500 ml', 'un', 3.5],
      ] },
    ],
  },
  {
    id: 'padaria', nome: 'Padaria / Confeitaria', icone: '🥖', descricao: 'Pães, salgados, doces e frios',
    categorias: [
      { nome: 'Pães', icone: '🥖', produtos: [
        ['Pão francês', 'kg', 16.9], ['Pão de forma', 'un', 9], ['Pão doce', 'un', 4],
        ['Pão de queijo', 'kg', 39.9], ['Bisnaguinha (pacote)', 'un', 8],
      ] },
      { nome: 'Salgados', icone: '🥐', estoque: false, produtos: [
        ['Coxinha', 'un', 7], ['Esfiha', 'un', 6], ['Enroladinho de salsicha', 'un', 6], ['Pastel assado', 'un', 7],
      ] },
      { nome: 'Doces e bolos', icone: '🍰', produtos: [
        ['Bolo caseiro (fatia)', 'un', 7], ['Sonho', 'un', 6], ['Torta (fatia)', 'un', 12], ['Bolo no quilo', 'kg', 59.9],
      ] },
      { nome: 'Frios', icone: '🧀', produtos: [
        ['Queijo mussarela', 'kg', 54.9], ['Presunto', 'kg', 39.9], ['Mortadela', 'kg', 24.9],
      ] },
      { nome: 'Bebidas', icone: '☕', produtos: [
        ['Café coado', 'un', 4], ['Café com leite', 'un', 6], ['Leite 1 L', 'un', 6.5],
      ] },
    ],
  },
  {
    id: 'mercearia', nome: 'Mercearia / Minimercado', icone: '🛒', descricao: 'Alimentos, limpeza e higiene',
    categorias: [
      { nome: 'Mercearia', icone: '🥫', produtos: [
        ['Arroz 5 kg', 'un', 29.9], ['Feijão carioca 1 kg', 'un', 8.9], ['Açúcar 5 kg', 'un', 24.9],
        ['Óleo de soja 900 ml', 'un', 8.5], ['Café 500 g', 'un', 22.9], ['Macarrão 500 g', 'un', 4.9],
        ['Farinha de trigo 1 kg', 'un', 5.9], ['Sal 1 kg', 'un', 3.5],
      ] },
      { nome: 'Bebidas', icone: '🥤', produtos: [
        ['Refrigerante 2 L', 'un', 11], ['Água mineral 1,5 L', 'un', 4], ['Cerveja lata 350 ml', 'un', 4.5],
      ] },
      { nome: 'Limpeza', icone: '🧽', produtos: [
        ['Detergente 500 ml', 'un', 2.9], ['Sabão em pó 1 kg', 'un', 14.9], ['Água sanitária 1 L', 'un', 4.5],
        ['Esponja (pacote)', 'un', 4],
      ] },
      { nome: 'Higiene', icone: '🧴', produtos: [
        ['Papel higiênico 12 rolos', 'un', 19.9], ['Sabonete', 'un', 2.9], ['Creme dental', 'un', 4.9],
      ] },
    ],
  },
  {
    id: 'hortifruti', nome: 'Hortifruti / Sacolão', icone: '🥬', descricao: 'Frutas, verduras e legumes (venda por peso)',
    categorias: [
      { nome: 'Frutas', icone: '🍎', produtos: [
        ['Banana prata', 'kg', 6.99], ['Maçã', 'kg', 10.99], ['Laranja', 'kg', 4.99], ['Mamão formosa', 'kg', 6.99],
        ['Melancia', 'kg', 3.49], ['Uva', 'kg', 14.99], ['Abacaxi', 'un', 7.99], ['Limão', 'kg', 5.99],
      ] },
      { nome: 'Legumes', icone: '🥕', produtos: [
        ['Tomate', 'kg', 7.99], ['Batata', 'kg', 5.99], ['Cebola', 'kg', 4.99], ['Cenoura', 'kg', 4.99],
        ['Abobrinha', 'kg', 5.99], ['Mandioca', 'kg', 4.99],
      ] },
      { nome: 'Verduras', icone: '🥬', produtos: [
        ['Alface', 'un', 3.5], ['Couve (maço)', 'un', 3.5], ['Cheiro-verde (maço)', 'un', 2.5], ['Rúcula (maço)', 'un', 3.5],
      ] },
      { nome: 'Ovos', icone: '🥚', produtos: [['Ovos (dúzia)', 'dz', 12], ['Ovos (bandeja 30)', 'un', 26]] },
    ],
  },
  {
    id: 'acougue', nome: 'Açougue / Casa de carnes', icone: '🥩', descricao: 'Carnes, aves e embutidos por peso',
    categorias: [
      { nome: 'Bovinos', icone: '🥩', produtos: [
        ['Picanha', 'kg', 79.9], ['Alcatra', 'kg', 49.9], ['Contrafilé', 'kg', 52.9], ['Costela', 'kg', 26.9],
        ['Carne moída', 'kg', 34.9], ['Acém', 'kg', 32.9],
      ] },
      { nome: 'Suínos', icone: '🐖', produtos: [['Bisteca suína', 'kg', 22.9], ['Costelinha suína', 'kg', 26.9], ['Pernil', 'kg', 21.9]] },
      { nome: 'Aves', icone: '🍗', produtos: [['Frango inteiro', 'kg', 12.9], ['Coxa e sobrecoxa', 'kg', 13.9], ['Peito de frango', 'kg', 19.9]] },
      { nome: 'Embutidos', icone: '🌭', produtos: [['Linguiça toscana', 'kg', 22.9], ['Linguiça de frango', 'kg', 19.9]] },
      { nome: 'Churrasco', icone: '🔥', produtos: [['Carvão 4 kg', 'un', 22], ['Sal grosso 1 kg', 'un', 4]] },
    ],
  },
  {
    id: 'distribuidora', nome: 'Distribuidora de bebidas / Adega', icone: '🍺', descricao: 'Bebidas por unidade e fardo, gelo e carvão',
    categorias: [
      { nome: 'Cervejas', icone: '🍺', produtos: [
        ['Cerveja lata 350 ml', 'un', 4.5], ['Cerveja lata 350 ml (fardo 12)', 'fd', 49.9],
        ['Cerveja long neck', 'un', 7], ['Cerveja 600 ml', 'un', 11], ['Cerveja litrão 1 L', 'un', 12],
      ] },
      { nome: 'Refrigerantes e águas', icone: '🥤', produtos: [
        ['Refrigerante 2 L', 'un', 11], ['Refrigerante lata (fardo 6)', 'fd', 27], ['Água mineral 500 ml', 'un', 2.5],
        ['Água mineral (fardo 12)', 'fd', 22], ['Energético 473 ml', 'un', 12],
      ] },
      { nome: 'Destilados', icone: '🥃', produtos: [
        ['Cachaça 1 L', 'un', 18], ['Vodka 1 L', 'un', 38], ['Whisky 1 L', 'un', 120], ['Gin 750 ml', 'un', 75],
      ] },
      { nome: 'Gelo e carvão', icone: '🧊', produtos: [['Gelo 5 kg', 'un', 12], ['Gelo de coco', 'un', 3], ['Carvão 4 kg', 'un', 22]] },
    ],
  },
  {
    id: 'material_construcao', nome: 'Material de construção', icone: '🧱', descricao: 'Básicos, hidráulica, elétrica e pintura',
    categorias: [
      { nome: 'Básicos', icone: '🧱', produtos: [
        ['Cimento 50 kg', 'sc', 38], ['Cal hidratada 20 kg', 'sc', 18], ['Argamassa AC1 20 kg', 'sc', 16],
        ['Areia média', 'm3', 140], ['Brita 1', 'm3', 150], ['Tijolo 6 furos', 'mil', 850], ['Bloco de concreto 14x19x39', 'un', 3.8],
      ] },
      { nome: 'Ferragens', icone: '🔩', produtos: [
        ['Vergalhão 3/8" (barra 12 m)', 'pc', 48], ['Arame recozido', 'kg', 18], ['Prego 17x27', 'kg', 16],
      ] },
      { nome: 'Hidráulica', icone: '🚰', produtos: [
        ['Tubo PVC 25 mm (barra 6 m)', 'pc', 24], ['Joelho PVC 25 mm', 'un', 1.5], ['Registro de gaveta 3/4"', 'un', 45],
        ['Caixa d\'água 500 L', 'un', 320],
      ] },
      { nome: 'Elétrica', icone: '💡', produtos: [
        ['Fio 2,5 mm', 'm', 3.2], ['Fio 2,5 mm (rolo 100 m)', 'un', 289], ['Tomada 10 A', 'un', 9],
        ['Disjuntor 20 A', 'un', 18], ['Lâmpada LED 9 W', 'un', 8],
      ] },
      { nome: 'Pisos e revestimentos', icone: '🟫', produtos: [['Piso cerâmico 60x60', 'm2', 39.9], ['Rejunte 1 kg', 'un', 9]] },
      { nome: 'Pintura', icone: '🎨', produtos: [['Tinta acrílica 18 L', 'un', 289], ['Massa corrida 25 kg', 'un', 79], ['Rolo de lã 23 cm', 'un', 22]] },
    ],
  },
  {
    id: 'pet_shop', nome: 'Pet shop / Agropecuária', icone: '🐾', descricao: 'Rações, acessórios e serviços',
    categorias: [
      { nome: 'Rações', icone: '🦴', produtos: [
        ['Ração cão adulto 15 kg', 'sc', 139], ['Ração cão a granel', 'kg', 12], ['Ração gato adulto 10 kg', 'sc', 149],
        ['Ração gato a granel', 'kg', 16], ['Ração para aves', 'kg', 9],
      ] },
      { nome: 'Petiscos', icone: '🍖', produtos: [['Bifinho 60 g', 'un', 8], ['Osso natural', 'un', 12]] },
      { nome: 'Higiene', icone: '🧼', produtos: [['Areia sanitária 4 kg', 'un', 18], ['Tapete higiênico (30 un)', 'un', 49], ['Shampoo pet', 'un', 22]] },
      { nome: 'Acessórios', icone: '🎾', produtos: [['Coleira', 'un', 25], ['Comedouro', 'un', 15], ['Brinquedo', 'un', 18]] },
      { nome: 'Serviços', icone: '✂️', estoque: false, produtos: [['Banho porte pequeno', 'un', 45], ['Banho e tosa', 'un', 80]] },
    ],
  },
  {
    id: 'moda', nome: 'Roupas e calçados', icone: '👕', descricao: 'Vestuário, calçados e acessórios',
    categorias: [
      { nome: 'Feminino', icone: '👗', produtos: [['Blusa feminina', 'un', 49.9], ['Vestido', 'un', 89.9], ['Calça jeans feminina', 'un', 119.9]] },
      { nome: 'Masculino', icone: '👔', produtos: [['Camiseta masculina', 'un', 39.9], ['Camisa polo', 'un', 69.9], ['Bermuda', 'un', 59.9], ['Calça jeans masculina', 'un', 119.9]] },
      { nome: 'Infantil', icone: '🧸', produtos: [['Conjunto infantil', 'un', 59.9], ['Body bebê', 'un', 29.9]] },
      { nome: 'Calçados', icone: '👟', produtos: [['Tênis', 'par', 159.9], ['Chinelo', 'par', 29.9], ['Sandália', 'par', 79.9]] },
      { nome: 'Acessórios', icone: '👜', produtos: [['Boné', 'un', 39.9], ['Cinto', 'un', 49.9], ['Meia (par)', 'par', 12]] },
    ],
  },
  {
    id: 'cosmeticos', nome: 'Cosméticos e perfumaria', icone: '💄', descricao: 'Perfumes, maquiagem e cuidados',
    categorias: [
      { nome: 'Perfumes', icone: '🌸', produtos: [['Perfume 100 ml', 'un', 149.9], ['Body splash', 'un', 39.9], ['Desodorante colônia', 'un', 59.9]] },
      { nome: 'Maquiagem', icone: '💄', produtos: [['Batom', 'un', 29.9], ['Base líquida', 'un', 49.9], ['Máscara de cílios', 'un', 39.9], ['Pó compacto', 'un', 34.9]] },
      { nome: 'Cabelos', icone: '💇', produtos: [['Shampoo', 'un', 24.9], ['Condicionador', 'un', 24.9], ['Máscara capilar', 'un', 39.9]] },
      { nome: 'Pele e corpo', icone: '🧴', produtos: [['Hidratante corporal', 'un', 29.9], ['Protetor solar', 'un', 49.9], ['Sabonete líquido', 'un', 19.9]] },
    ],
  },
  {
    id: 'papelaria', nome: 'Papelaria / Presentes', icone: '✏️', descricao: 'Material escolar, escritório e presentes',
    categorias: [
      { nome: 'Escolar', icone: '📒', produtos: [['Caderno 10 matérias', 'un', 29.9], ['Caneta esferográfica', 'un', 2.5], ['Lápis preto', 'un', 1.5], ['Borracha', 'un', 2], ['Lápis de cor 12 cores', 'un', 14.9], ['Mochila', 'un', 99.9]] },
      { nome: 'Escritório', icone: '📎', produtos: [['Papel A4 (500 folhas)', 'un', 32], ['Grampeador', 'un', 22], ['Pasta com elástico', 'un', 5]] },
      { nome: 'Serviços', icone: '🖨️', estoque: false, produtos: [['Impressão P&B', 'un', 1], ['Impressão colorida', 'un', 2.5], ['Xerox', 'un', 0.5], ['Plastificação', 'un', 5]] },
      { nome: 'Presentes', icone: '🎁', produtos: [['Caneca personalizada', 'un', 35], ['Embalagem para presente', 'un', 5]] },
    ],
  },
  {
    id: 'outro', nome: 'Outro / Começar do zero', icone: '📦', descricao: 'Catálogo em branco, você cadastra tudo',
    categorias: [{ nome: 'Geral', icone: '📦', produtos: [] }],
  },
];

// Grupo (para a tela de boas-vindas) e modo da tela do caixa recomendado para cada ramo.
//  cardapio: botões grandes com foto | balanca: peso primeiro, com teclado | balcao: leitor de código e lista
const PERFIL = {
  lanchonete: ['alimentacao', 'cardapio'], pizzaria: ['alimentacao', 'cardapio'], acaiteria: ['alimentacao', 'cardapio'],
  restaurante: ['alimentacao', 'cardapio'], padaria: ['alimentacao', 'cardapio'],
  hortifruti: ['peso', 'balanca'], acougue: ['peso', 'balanca'],
  mercearia: ['varejo', 'balcao'], distribuidora: ['varejo', 'balcao'], pet_shop: ['varejo', 'balcao'],
  moda: ['varejo', 'balcao'], cosmeticos: ['varejo', 'balcao'], papelaria: ['varejo', 'balcao'],
  material_construcao: ['construcao', 'balcao'], outro: ['outro', 'cardapio'],
};
export const MODOS_TELA = ['cardapio', 'balanca', 'balcao'];
export const modoPadrao = (id) => (PERFIL[id] || PERFIL.outro)[1];

export function listaSegmentos() {
  return SEGMENTOS.map((s) => ({
    id: s.id, nome: s.nome, icone: s.icone, descricao: s.descricao,
    grupo: (PERFIL[s.id] || PERFIL.outro)[0], modo: modoPadrao(s.id),
    produtos: s.categorias.reduce((n, c) => n + c.produtos.length, 0),
  }));
}

export function segmentoPorId(id) {
  return SEGMENTOS.find((s) => s.id === id) || null;
}
