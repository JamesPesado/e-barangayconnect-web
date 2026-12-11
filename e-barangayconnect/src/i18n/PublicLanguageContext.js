import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './en';
import tl from './tl';
import featuresEn from './featuresEn';
import featuresTl from './featuresTl';

const dictionaries = {
  en: { ...en, ...featuresEn },
  tl: { ...tl, ...featuresTl },
};
const LanguageContext = createContext(null);
const originalText = new WeakMap();
const originalAttributes = new WeakMap();
const translatableAttributes = ['placeholder', 'aria-label', 'title'];

function getTranslationValue(dictionary, path) {
  return path.split('.').reduce((value, part) => value && value[part], dictionary);
}

function flattenTranslations(dictionary, prefix = '', result = []) {
  Object.entries(dictionary).forEach(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') result.push([path, value]);
    else if (value && typeof value === 'object') flattenTranslations(value, path, result);
  });
  return result;
}

function normalizeTranslationText(text) {
  return text.trim().replace(/\s+/g, ' ');
}

const englishTextIndex = new Map(
  flattenTranslations(dictionaries.en).map(([key, value]) => [normalizeTranslationText(value), key])
);

function translatePublicContent(root, language) {
  if (!root) return;
  const dictionary = dictionaries[language];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (!originalText.has(node)) originalText.set(node, node.nodeValue);
    const source = originalText.get(node);
    const normalized = normalizeTranslationText(source);
    const key = englishTextIndex.get(normalized);
    if (key) {
      const leadingWhitespace = source.match(/^\s*/)[0];
      const trailingWhitespace = source.match(/\s*$/)[0];
      const translated = language === 'en'
        ? source
        : `${leadingWhitespace}${getTranslationValue(dictionary, key)}${trailingWhitespace}`;
      if (node.nodeValue !== translated) node.nodeValue = translated;
    }
    node = walker.nextNode();
  }

  root.querySelectorAll('*').forEach((element) => {
    translatableAttributes.forEach((attribute) => {
      if (!element.hasAttribute(attribute)) return;
      let originals = originalAttributes.get(element);
      if (!originals) {
        originals = {};
        originalAttributes.set(element, originals);
      }
      if (!(attribute in originals)) originals[attribute] = element.getAttribute(attribute);
      const source = originals[attribute];
      const key = englishTextIndex.get(normalizeTranslationText(source));
      if (!key) return;
      const translated = language === 'en' ? source : getTranslationValue(dictionary, key);
      if (element.getAttribute(attribute) !== translated) element.setAttribute(attribute, translated);
    });
  });
}

function getInitialLanguage() {
  try {
    return window.localStorage.getItem('ebc_lang') === 'tl' ? 'tl' : 'en';
  } catch (error) {
    console.error('Unable to read the saved language preference.', error);
    return 'en';
  }
}

export function PublicLanguageProvider({ children }) {
  const [language, setLanguageState] = useState(getInitialLanguage);
  const dictionary = dictionaries[language];
  const t = useCallback((key, values = {}) => {
    const translation = getTranslationValue(dictionary, key);
    if (typeof translation !== 'string') {
      console.error(`Missing ${language} translation: ${key}`);
      return key;
    }
    return translation.replace(/\{(\w+)\}/g, (match, name) => (
      Object.prototype.hasOwnProperty.call(values, name) ? values[name] : match
    ));
  }, [dictionary, language]);
  const setLanguage = useCallback((nextLanguage) => {
    if (nextLanguage === 'en' || nextLanguage === 'tl') setLanguageState(nextLanguage);
  }, []);

  useEffect(() => {
    const originalTitle = document.title;
    const metaDescription = document.querySelector('meta[name="description"]');
    const originalDescription = metaDescription ? metaDescription.getAttribute('content') : null;
    try {
      window.localStorage.setItem('ebc_lang', language);
    } catch (error) {
      console.error('Unable to save the language preference.', error);
    }
    document.documentElement.lang = language;
    document.title = `eBarangay Connect | ${t('nav.digitalServices')}`;
    if (metaDescription) metaDescription.setAttribute('content', t('hero.description'));

    window.ebcCurrentLanguage = language;
    window.ebcT = t;
    const publicRoot = document.querySelector('.public-root');
    const updateTranslations = () => translatePublicContent(publicRoot, language);
    updateTranslations();
    const observer = publicRoot ? new MutationObserver(updateTranslations) : null;
    if (observer) observer.observe(publicRoot, {
      attributes: true,
      attributeFilter: ['placeholder', 'aria-label', 'title'],
      characterData: true,
      childList: true,
      subtree: true,
    });
    window.dispatchEvent(new CustomEvent('ebc:language-changed', { detail: { language } }));

    return () => {
      if (observer) observer.disconnect();
      if (window.ebcT === t) {
        delete window.ebcT;
        delete window.ebcCurrentLanguage;
      }
      document.documentElement.lang = 'en';
      document.title = originalTitle;
      if (metaDescription && originalDescription !== null) metaDescription.setAttribute('content', originalDescription);
    };
  }, [language, t]);

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function usePublicLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('usePublicLanguage must be used within PublicLanguageProvider.');
  return context;
}
