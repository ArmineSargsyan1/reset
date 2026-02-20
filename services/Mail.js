import path from 'path';
import ejs from 'ejs';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const { EMAIL, EMAIL_PASSWORD, EMAIL_HOST, EMAIL_PORT, EMAIL_SECURE } = process.env;


const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL,
    pass: process.env.EMAIL_PASSWORD,
  },
});

export const sendMail = async ({to, subject, template, templateData = {}, attachments = [], cc, bcc,}) => {
  try {
    // Resolve template path relative to this file
    const templatePath = path.resolve('./views/email', `${template}.ejs`);
    const html = await ejs.renderFile(templatePath, templateData);

    const mailOptions = {
      from: EMAIL,
      to,
      subject,
      html,
      cc,
      bcc,
      attachments,
    };

    const info = await transporter.sendMail(mailOptions);
    return info;
  } catch (error) {
    throw error;
  }
};
