/**
 * Texts that are saved together with the user's data (sample entries, card bill payments, unnamed users).
 * They stay available in every language, because data may be created or translated before a language is downloaded.
 */
export const DATA_MESSAGES = {
  'sample.userName': { de: 'Du', en: 'You', es: 'Tú', fr: 'Toi', it: 'Tu', pt: 'Você' },
  'sample.salary': { de: 'Gehalt', en: 'Salary', es: 'Salario', fr: 'Salaire', it: 'Stipendio', pt: 'Salário' },
  'sample.rent': { de: 'Miete', en: 'Rent', es: 'Alquiler', fr: 'Loyer', it: 'Affitto', pt: 'Aluguel' },
  'sample.monthlyGroceries': { de: 'Monatlicher Lebensmitteleinkauf', en: 'Monthly groceries', es: 'Compra del mes', fr: 'Courses du mois', it: 'Spesa mensile', pt: 'Compra do mês' },
  'sample.lunch': { de: 'Mittagessen in der Innenstadt', en: 'Lunch downtown', es: 'Almuerzo en el centro', fr: 'Déjeuner en ville', it: 'Pranzo in centro', pt: 'Almoço no centro' },
  'sample.rideApp': { de: 'Fahrt mit Fahrdienst', en: 'Ride-hailing trip', es: 'Viaje en app', fr: 'Trajet VTC', it: 'Corsa con app di trasporto', pt: 'Corrida de aplicativo' },
  'sample.freelance': { de: 'Freelance-Projekt', en: 'Freelance project', es: 'Proyecto freelance', fr: 'Projet freelance', it: 'Progetto freelance', pt: 'Projeto freelance' },
  'sample.electricity': { de: 'Stromrechnung', en: 'Electric bill', es: 'Factura de luz', fr: 'Facture d’électricité', it: 'Bolletta elettrica', pt: 'Energia elétrica' },
  'sample.cinema': { de: 'Kino mit Freunden', en: 'Cinema with friends', es: 'Cine con amigos', fr: 'Cinéma entre amis', it: 'Cinema con amici', pt: 'Cinema com amigos' },
  'sample.pharmacy': { de: 'Apotheke', en: 'Pharmacy', es: 'Farmacia', fr: 'Pharmacie', it: 'Farmacia', pt: 'Farmácia' },
  'sample.familyDinner': { de: 'Familienessen', en: 'Family dinner', es: 'Cena en familia', fr: 'Dîner en famille', it: 'Cena in famiglia', pt: 'Jantar em família' },
  'sample.streaming': { de: 'Streaming-Abo', en: 'Streaming subscription', es: 'Suscripción de streaming', fr: 'Abonnement streaming', it: 'Abbonamento streaming', pt: 'Assinatura de streaming' },
  'sample.savingsTransfer': { de: 'Überweisung auf Sparkonto', en: 'Transfer to savings', es: 'Ahorro para reserva', fr: 'Virement vers l’épargne', it: 'Trasferimento ai risparmi', pt: 'Reserva para poupança' },
  'sample.supermarket': { de: 'Supermarkt', en: 'Supermarket', es: 'Supermercado', fr: 'Supermarché', it: 'Supermercato', pt: 'Supermercado' },
  'sample.restaurant': { de: 'Restaurant', en: 'Restaurant', es: 'Restaurante', fr: 'Restaurant', it: 'Ristorante', pt: 'Restaurante' },
  'sample.fuel': { de: 'Tanken und Verkehr', en: 'Fuel and transport', es: 'Combustible y transporte', fr: 'Carburant et transports', it: 'Carburante e trasporti', pt: 'Combustível e transporte' },
  'sample.houseBills': { de: 'Haushaltsrechnungen', en: 'Household bills', es: 'Facturas de casa', fr: 'Charges du foyer', it: 'Spese della casa', pt: 'Contas da casa' },
  'sample.concert': { de: 'Konzert', en: 'Concert', es: 'Concierto', fr: 'Concert', it: 'Concerto', pt: 'Show' },
  'sample.doctor': { de: 'Arzttermin', en: 'Doctor appointment', es: 'Consulta médica', fr: 'Rendez-vous médical', it: 'Visita medica', pt: 'Consulta' },
  'sample.sneakers': { de: 'Neue Turnschuhe', en: 'New sneakers', es: 'Zapatillas nuevas', fr: 'Nouvelles baskets', it: 'Scarpe nuove', pt: 'Tênis novo' },
  'sample.refund': { de: 'Erstattung', en: 'Refund', es: 'Reembolso', fr: 'Remboursement', it: 'Rimborso', pt: 'Reembolso' },
  'sample.transport': { de: 'Verkehr', en: 'Transport', es: 'Transporte', fr: 'Transports', it: 'Trasporti', pt: 'Transporte' },
  'sample.onlineCourse': { de: 'Online-Kurs', en: 'Online course', es: 'Curso en línea', fr: 'Formation en ligne', it: 'Corso online', pt: 'Curso online' },
  'sample.leisure': { de: 'Freizeit', en: 'Leisure', es: 'Ocio', fr: 'Loisirs', it: 'Svago', pt: 'Lazer' },
  'credit.invoiceTransferDescription': { de: 'Kartenrechnungszahlung {account} (Abrechnung {date})', en: 'Card bill payment {account} (closing {date})', es: 'Pago de la factura de la tarjeta {account} (cierre {date})', fr: 'Paiement de la facture de carte {account} (clôture {date})', it: 'Pagamento estratto conto carta {account} (chiusura {date})', pt: 'Pagamento da fatura do cartão {account} (fechamento {date})' },
  'imports.noDescription': { de: 'Eintrag', en: 'Entry', es: 'Movimiento', fr: 'Opération', it: 'Movimento', pt: 'Lançamento' },
  'users.unnamed': { de: 'Nutzer', en: 'User', es: 'Usuario', fr: 'Utilisateur', it: 'Utente', pt: 'Usuário' },
} as const;

export type DataMessageKey = keyof typeof DATA_MESSAGES;
