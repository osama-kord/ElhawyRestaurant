import { Link } from 'react-router-dom';
import { ArrowLeft, Flame, HandHeart, HeartHandshake, Leaf, Sparkles, Timer, UtensilsCrossed } from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { SmartImage } from '../components/SmartImage';
import { useLanguage } from '../context/LanguageContext';
import styles from './AboutPage.module.css';
import { Eyebrow } from '../components/Eyebrow';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

export function AboutPage() {
  useDocumentMeta('حكايتنا');
  const { t, language } = useLanguage();
  const ar = language === 'ar';
  const values = [
    { icon: Flame, title: ar ? 'النار أصول' : 'Fire first', text: ar ? 'نشوي كل طلب على الفحم، عشان الطعم الدخاني يفضل في كل لقمة.' : 'Every order meets charcoal for that unmistakable smoky finish.' },
    { icon: Leaf, title: ar ? 'مكونات نعرفها' : 'Honest ingredients', text: ar ? 'لحمة وخضرة وتوابل بنختارها كل يوم، من غير ما نغيّر الوصفة على مزاجنا.' : 'Meat, produce and spices selected daily, with no shortcuts.' },
    { icon: HeartHandshake, title: ar ? 'مائدة للكل' : 'A table for everyone', text: ar ? 'من ساندويتش سريع لسفرة العيلة الكبيرة، كل حد يلاقي حاجة تحبها.' : 'From a quick sandwich to the whole family feast, there is something for everyone.' },
    { icon: Timer, title: ar ? 'وقتك محترم' : 'Your time matters', text: ar ? 'نبدأ التحضير بعد تأكيد طلبك، ونرتّب كل حاجة علشان توصلك سخنة.' : 'We start after confirmation and pack everything to arrive hot.' },
  ];
  return (
    <>
      <section className="pageHero"><div className="container pageHeroContent"><Eyebrow ar="حكاية الحاوي" en="THE ELHAWY STORY" /><h1>{t('aboutTitle')}</h1><p>{t('aboutSubtitle')}</p></div></section>
      <section className="section"><div className={`container ${styles.story}`}>
        <div className={styles.storyVisual}><SmartImage src="/images/story-grill.webp" alt={ar ? 'تحضير المشويات على الفحم في الحاوي' : 'Preparing charcoal grills at Elhawy'} loading="eager" /><div className={styles.storyShade} /><div className={styles.storyCaption}><Flame size={25} /><span>ELHAWY GRILL</span><strong>{ar ? 'الطعم اللي بيبدأ من النار' : 'Flavour starts at the fire'}</strong></div></div>
        <div className={styles.storyContent}><span className="eyebrow">{t('ourStory')}</span><h2>{ar ? 'حكايتنا بسيطة.. المائدة أحلى لما تكون مليانة' : 'Our story is simple: the best tables are full'}</h2><p>{ar ? 'الحاوي اتولد من فكرة مصرية جدًا: إن الأكلة الحلوة مش محتاجة تعقيد، محتاجة مكونات صح، صبر على النار، وحد يقدّر التفاصيل.' : 'Elhawy began with a very Egyptian idea: great food does not need complexity. It needs honest ingredients, patience over the fire and care for the details.'}</p><p>{ar ? 'من أول قطعة لحمة بتلمع على الشواية، لحد آخر رشة توابل على السلطة، كل تفصيلة عندنا ليها سبب. عايزين كل زيارة تبقى اقرب لزيارة بيتكم، وكل طلب يخليك ترجع تاني.' : 'From the first cut of meat meeting the grill to the final seasoning on a salad, every detail has a reason. We want each visit to feel welcoming and every order to bring you back.'}</p><div className={styles.signature}><span>ELHAWY</span><small>{ar ? 'من الحاوي.. بمحبة' : 'From Elhawy, with love'}</small></div></div>
      </div></section>

      <section className={`section ${styles.valuesSection}`}><div className="container"><SectionHeading eyebrow={ar ? 'اللي بنؤمن بيه' : 'What we believe'} title={ar ? 'تفاصيل صغيرة.. بتعمل الفرق الكبير' : 'Small details. A big difference.'} text={ar ? 'مش بس بنبيع أكل؛ بنبني تجربة كاملة حوالين الطبق.' : 'We do not just serve food. We build an experience around every plate.'} align="center" /><div className={styles.valuesGrid}>{values.map(({ icon: Icon, title, text }) => <article key={title}><span><Icon size={28} strokeWidth={1.5} /></span><h3>{title}</h3><p>{text}</p></article>)}</div></div></section>

      <section className="section"><div className={`container ${styles.craft}`}><div><span className="eyebrow">{ar ? 'سر النكهة' : 'The flavour craft'}</span><h2>{ar ? 'من التتبيلة للشواية.. مفيش خطوة مصادفة' : 'Nothing from marinade to grill is accidental'}</h2><p>{ar ? 'خلطتنا متعملة علشان توازن بين التوابل الدافئة والليمون والزعادي. واللحمة بتستنى وقتها على الفحم، مش بتستعجل علشان توصل.' : 'Our marinades balance warm spice, lemon and sumac. The meat gets the time it needs over charcoal—never rushed.'}</p><Link to="/menu" className="btn btnDark">{t('viewMenu')}<ArrowLeft size={17} /></Link></div><ol className={styles.craftSteps}>{[
        [ar ? 'اختيار وتقطيع' : 'Select and cut', ar ? 'قطع متساوية عشان كل لقمة تطبخ بنفس المستوى.' : 'Consistent cuts for an even cook.'],
        [ar ? 'تتبيلة وراحة' : 'Marinate and rest', ar ? 'توابل طازة ووقت كفاية علشان النكهة تدخل.' : 'Fresh spices and enough time for flavour to settle.'],
        [ar ? 'فحم وشوي' : 'Charcoal and grill', ar ? 'حرارة متوازنة ولحظة شوي صح، من غير ما النكهة تضيع.' : 'Balanced heat and the right moment, without losing character.'],
      ].map(([title, text], index) => <li key={title}><span>0{index + 1}</span><div><h3>{title}</h3><p>{text}</p></div>{index === 0 ? <Sparkles size={20} /> : index === 1 ? <HandHeart size={20} /> : <UtensilsCrossed size={20} />}</li>)}</ol></div></section>

      <section className={styles.cta}><div className={`container ${styles.ctaInner}`}><div><Eyebrow ar="مشويات الحاوي" en="ELHAWY GRILL" /><h2>{ar ? 'الحكاية تكمل بأول طلب' : 'Your order is the next chapter'}</h2><p>{ar ? 'اختار طبقك، وخلّي الباقي علينا.' : 'Pick your plate. Leave the rest to us.'}</p></div><Link to="/menu" className="btn btnPrimary btnLg">{t('orderNow')}<ArrowLeft size={18} /></Link></div></section>
    </>
  );
}
