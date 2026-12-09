"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { Badge } from "./Badge";
import { LandingIcon } from "./Icon";
import { animateFaq } from "./animations/faq";

const questions = [
  {
    question: "What is TernSkool?",
    answer: "TernSkool is a platform that helps students, instructors, and schools manage attendance and coursework in one place. Students can record their attendance and submit required work, and instructors can review it, which cuts down on paperwork and manual tracking.",
  },
  {
    question: "Who can use TernSkool?",
    answer: "TernSkool is for students and instructors. Students use it to log attendance and send in submissions, instructors use it to monitor and review them.",
  },
  {
    question: "Can instructors approve or reject my submissions?",
    answer: "Yes. Instructors review what you submit and can approve it or reject it, usually with feedback. If a submission is rejected, you'll see the reason, so you can fix it and resubmit.",
  },
  {
    question: "Is my data secure?",
    answer: "Yes. Your information is protected with industry-standard security measures, and only authorized users, such as you, your instructors, can access your records. Your data is used only to run the platform.",
  },
];

export function Faq() {
  const section = useRef<HTMLElement>(null);
  const [openQuestion, setOpenQuestion] = useState<number | null>(null);
  useGSAP(() => {
    if (section.current) return animateFaq(section.current);
  }, { scope: section });

  return (
    <section aria-labelledby="faq-title" className="landing-faq" id="faqs" ref={section}>
      <div className="landing-container faq-layout">
        <div>
          <Badge>FAQs</Badge>
          <h2 className="section-heading ui-heading-2" id="faq-title">Frequently Asked <em>Questions</em></h2>
          <div className="faq-list">
            {questions.map(({ question, answer }, index) => (
              <details
                className="faq-item"
                data-faq-panel
                key={question}
                open={openQuestion === index}
              >
                <summary
                  aria-controls={`faq-answer-${index}`}
                  aria-expanded={openQuestion === index}
                  onClick={(event) => {
                    event.preventDefault();
                    setOpenQuestion((current) => current === index ? null : index);
                  }}
                >
                  <span>{question}</span><LandingIcon className="faq-chevron" name="chevronDown" />
                </summary>
                <div className="faq-answer" data-faq-content id={`faq-answer-${index}`}>
                  <p>{answer}</p>
                </div>
              </details>
            ))}
          </div>
        </div>
        <div className="faq-illustration">
          <Image alt="A student thinking through a practicum question" height={382} src="/images/thinking.jpg" width={512} />
        </div>
      </div>
    </section>
  );
}
