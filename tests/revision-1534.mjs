export const viajes=[
    'Si quisiera hacer un viaje a Nueva York, ayúdame a hacer un plan.',
    'Si quisiera ir a Lima','Si quisiéramos viajar a Roma','Si quisiera viajar a París',
    'Si quisiéramos ir a Madrid','Estoy pensando en ir a Nueva York','Me gustaría conocer México',
    '¿Qué tal un viaje a Bogotá?','Nos vamos a Lima en febrero del 2027',
    ...['planear','organizar','armar'].flatMap(v=>['viaje','plan'].flatMap(n=>
        ['a','para'].map(p=>'Ayúdame a '+v+' un '+n+' '+p+' Nueva York')))
];
export const fechas=[
    'Serían tres días para febrero de 2027.', 'tres días', 'una semana', 'del 18 al 21',
    'en febrero del 2027','la segunda semana de marzo','el puente de noviembre',
    'cinco días en abril del 2028','del 18 al 21 de marzo de 2029','en mayo',
    'del 29 al 31 de febrero de 2027','dos días en junio','una semana en julio de 2031'
];
export const ruidos=['*laughs* *laughs*','[música]','(risas)','Gracias por ver','Subtítulos por…',
    '!!!','?','...','hola hola','sí sí sí','*laughs*','[aplausos]','(música)','gracias por ver el video',
    'Subtítulos por el equipo','[silencio]','[laughter]'];
export const confusas=['Ya, supaya, extra.','supaya','flur bim','taz nop zup','plif plof','zux yeps',
    'blor quax','tilp zuli','nup til zip zep','zur qop','truk pil','vop mip'];
